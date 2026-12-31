import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeATexto, type Importe } from "../../../primitivas/dinero/importe";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { anularMovimientoEnTx } from "../casos-de-uso/anular-movimiento-en-tx";
import { dejarConstancia } from "../casos-de-uso/comun";
import type { TxDeCaja } from "../casos-de-uso/contrato";
import { decidirPorHuella, huellaDeCampos } from "../dominio/huella";
import { huellaDeAnulacion } from "../dominio/idempotencia-de-operacion";
import { decidirMovimientoManual } from "../dominio/movimiento";
import type {
  EntradaDeAnularIngresoPorOrigen,
  EntradaDeIngresoPorOrigen,
  ErrorAlAnularIngreso,
  ErrorAlIngresar,
  ErrorDeLaAnulacionDePago,
  OrigenDeIngreso,
  SalidaDeAnularIngresoPorOrigen,
  SalidaDeIngresoPorOrigen,
} from "./contrato";
import { claveDeEgreso } from "./egreso-por-origen";
import { tomarLaSesionParaMover } from "./sesion-para-mover";

/** La clave del ingreso de un origen: una por origen, así repetir el reintegro no mete la plata dos veces. */
export function claveDeIngreso(origen: OrigenDeIngreso): string {
  return `ingreso_${origen.tipo.toLowerCase()}_${origen.id}`;
}

/** La clave de la anulación de ese ingreso (otra clave: la tabla de movimientos tiene una sola clave única por empresa). */
export function claveDeAnulacionDeIngreso(origen: OrigenDeIngreso): string {
  return `anulacion_${claveDeIngreso(origen)}`;
}

/**
 * El egreso del pago que se anula, comprobado contra lo pedido: existe, salió en efectivo de la misma sucursal y por el mismo importe, su sesión ya no está abierta y nadie lo anuló. Con la sesión
 * abierta el camino es `anularEgresoEnTx`; así las dos puertas nunca devuelven la misma plata. Previene: que entre plata que nunca salió, o que un pago se devuelva dos veces.
 */
async function egresoQueSeDevuelve(
  tx: TxDeCaja,
  empresaId: ContextoOperativo["empresaId"],
  entrada: EntradaDeIngresoPorOrigen,
  importe: Importe,
): Promise<Resultado<string, ErrorDeLaAnulacionDePago>> {
  const guardado = await tx.movimientos.obtenerPorClave(
    empresaId,
    claveDeEgreso({ tipo: "PAGO_A_PROVEEDOR", id: entrada.origen.id }),
  );
  if (guardado === null) return err("PAGO_SIN_EGRESO_DE_CAJA");
  const egreso = await tx.movimientos.obtener(empresaId, guardado.id);
  if (egreso === null) throw new Error("invariante rota: un egreso sin su movimiento");
  if ((await tx.movimientos.anulacionDe(empresaId, egreso.id)) !== null) {
    return err("EGRESO_DE_CAJA_YA_ANULADO");
  }
  if (egreso.estadoDeLaSesion === "ABIERTA") return err("EGRESO_DE_CAJA_SE_PUEDE_ANULAR");
  const efectivo = await tx.mediosDePago.obtenerEfectivo(empresaId);
  const coincide =
    egreso.sucursalId === entrada.sucursalId &&
    egreso.medioDePagoId === efectivo?.id &&
    egreso.importe.unidades === -importe.unidades;
  return coincide ? ok(egreso.id) : err("INGRESO_NO_COINCIDE_CON_EL_EGRESO");
}

/**
 * Mete UN ingreso de efectivo en la caja abierta (PR-CAJ-5): el espejo de entrada de `registrarEgresoEnTx`, en la transacción del llamador (Compras: el reintegro del proveedor) y sin
 * autorizar (el permiso es el de la acción de compras). Orden: persona del contexto, serializable, validación del importe y del motivo (la regla del movimiento manual, clase
 * `INGRESO_MANUAL`), BÚSQUEDA POR CLAVE ANTES DE MIRAR LA SESIÓN (misma clave y misma huella: lo ya hecho con `yaExistia`; otra huella: `CLAVE_REUTILIZADA`), caja activa de la sucursal pedida,
 * sesión `ABIERTA` tomada `FOR UPDATE` (así el inicio del cierre detecta al ingreso en vuelo) y jornada abierta (`tomarLaSesionParaMover`, la misma del egreso). Siempre entra por el EFECTIVO de la
 * empresa y sin cuenta. Sin sesión abierta o en cierre falla cerrado con su error tipado: nunca queda «pendiente de ingresar». Inserta el `INGRESO_MANUAL` y su auditoría con el origen.
 * No es un cobro: no toca `cobro` ni `movimiento_de_dinero`, así que no suma a «cobrado» ni aparece como devolvible.
 * Previene: la plata de un reintegro que entra dos veces por un doble clic, que entra con la caja cerrada o que no queda contada en el cierre.
 */
export async function registrarIngresoEnTx(
  tx: TxDeCaja,
  contexto: ContextoOperativo,
  entrada: EntradaDeIngresoPorOrigen,
): Promise<Resultado<SalidaDeIngresoPorOrigen, ErrorAlIngresar>> {
  const { empresaId, ahora } = contexto;
  if (contexto.personaId === null) return err("SIN_PERMISO");
  if ((await tx.cobros.aislamientoDeLaTransaccion()) !== "serializable") {
    throw new Error("registrarIngresoEnTx solo corre en una transacción serializable");
  }
  const persona = contexto.personaId;
  const movimiento = decidirMovimientoManual({
    sentido: "INGRESO",
    importe: entrada.importe,
    motivo: entrada.motivo,
  });
  if (!movimiento.ok) return movimiento;
  const clave = claveDeIngreso(entrada.origen);
  // La sesión todavía no se conoce (se busca por clave ANTES de mirarla): la huella lleva la caja, que es lo que pidió quien registra.
  const huella = huellaDeCampos([
    "caja.ingreso_por_origen",
    entrada.cajaId,
    movimiento.valor.clase,
    movimiento.valor.importe.moneda,
    importeATexto(movimiento.valor.importe),
    movimiento.valor.motivo,
  ]);
  const previa = await tx.movimientos.obtenerHuellaPorClave(empresaId, clave);
  if (previa !== null) {
    if (decidirPorHuella(previa.huella, huella) === "CLAVE_REUTILIZADA") {
      return err("CLAVE_REUTILIZADA");
    }
    return ok({ movimientoId: previa.id, sesionId: previa.sesionId, yaExistia: true });
  }

  let egresoOriginal: string | null = null;
  if (entrada.origen.tipo === "ANULACION_DE_PAGO_A_PROVEEDOR") {
    const devuelto = await egresoQueSeDevuelve(tx, empresaId, entrada, movimiento.valor.importe);
    if (!devuelto.ok) return devuelto;
    egresoOriginal = devuelto.valor;
  }

  const tomada = await tomarLaSesionParaMover(tx, empresaId, entrada);
  if (!tomada.ok) return tomada;
  const sesion = tomada.valor;
  const efectivo = await tx.mediosDePago.obtenerEfectivo(empresaId);
  if (efectivo === null) throw new Error("invariante rota: una sesión sin medio efectivo");

  const movimientoId = await tx.movimientos.insertarSiNoExiste({
    empresa: empresaId,
    sesionId: sesion.id,
    clase: movimiento.valor.clase,
    medioDePagoId: efectivo.id,
    cuentaDeCobroId: null,
    importe: movimiento.valor.importe,
    motivo: movimiento.valor.motivo,
    anulaA: null,
    corrigeJornada: null,
    registradoEn: ahora,
    registradoPor: persona,
    claveDeIdempotencia: clave,
    huella,
  });
  if (movimientoId === null) {
    // Otro pedido con esta misma clave se adelantó (y esta transacción lo ve recién ahora): es una repetición, no un error.
    const ganadora = await tx.movimientos.obtenerHuellaPorClave(empresaId, clave);
    if (ganadora === null) {
      throw new Error("invariante rota: el ingreso chocó con algo que no es su clave");
    }
    return decidirPorHuella(ganadora.huella, huella) === "CLAVE_REUTILIZADA"
      ? err("CLAVE_REUTILIZADA")
      : ok({ movimientoId: ganadora.id, sesionId: ganadora.sesionId, yaExistia: true });
  }
  await dejarConstancia(tx, contexto, persona, {
    accion: "MOVIMIENTO_MANUAL_REGISTRADO",
    entidad: "movimiento_caja",
    entidadId: movimientoId,
    despues: {
      sesionId: sesion.id,
      clase: movimiento.valor.clase,
      importe: importeATexto(movimiento.valor.importe),
      motivo: movimiento.valor.motivo,
      origenTipo: entrada.origen.tipo,
      origenId: entrada.origen.id,
      // El movimiento de hoy nombra al original (A-116).
      ...(egresoOriginal === null ? {} : { movimientoOriginalId: egresoOriginal }),
    },
  });
  return ok({ movimientoId, sesionId: sesion.id, yaExistia: false });
}

/**
 * Deshace el ingreso de un origen (el reintegro se anula): busca el ingreso por su clave y llama a `anularMovimientoEnTx`, la UNICA manera de anular un movimiento de caja (PR-CAJ-6): el espejo
 * exacto con un registro NUEVO y motivo obligatorio, la sesión del ingreso tomada `FOR UPDATE` y el piso de cero (DEC-CAJ-104) medido antes de escribir. Acá no se repite nada de eso. En la
 * transacción del llamador y sin autorizar (quien anula el reintegro en Compras es gerente o administrador: `puedeAnularDeOtros`). Sin ingreso para ese origen (el reintegro no fue en efectivo)
 * devuelve `anulacionId: null` y no escribe. Solo mientras ESA MISMA sesión siga `ABIERTA`; ya anulado: `MOVIMIENTO_YA_ANULADO`; si dejaría el efectivo por debajo de cero:
 * `CAJA_SIN_EFECTIVO_SUFICIENTE` y no se escribe nada.
 * Previene: anular un reintegro cuya plata ya se gastó y dejar la caja mostrando plata que no tiene, y devolver dos veces la misma plata por un doble clic.
 */
export async function anularIngresoEnTx(
  tx: TxDeCaja,
  contexto: ContextoOperativo,
  entrada: EntradaDeAnularIngresoPorOrigen,
): Promise<Resultado<SalidaDeAnularIngresoPorOrigen, ErrorAlAnularIngreso>> {
  const { empresaId } = contexto;
  if (contexto.personaId === null) return err("SIN_PERMISO");
  if ((await tx.cobros.aislamientoDeLaTransaccion()) !== "serializable") {
    throw new Error("anularIngresoEnTx solo corre en una transacción serializable");
  }
  const persona = contexto.personaId;
  const del = await tx.movimientos.obtenerPorClave(empresaId, claveDeIngreso(entrada.origen));
  if (del === null) return ok({ anulacionId: null });
  const original = await tx.movimientos.obtener(empresaId, del.id);
  if (original === null) throw new Error("invariante rota: un ingreso sin su movimiento");

  const anulada = await anularMovimientoEnTx(tx, contexto, persona, {
    original,
    claveDeIdempotencia: claveDeAnulacionDeIngreso(entrada.origen),
    huella: huellaDeAnulacion({ movimientoId: original.id, motivo: entrada.motivo }),
    motivo: entrada.motivo,
    puedeAnularDeOtros: true,
    constanciaExtra: { origenTipo: entrada.origen.tipo, origenId: entrada.origen.id },
  });
  return anulada.ok ? ok({ anulacionId: anulada.valor.anulacionId }) : anulada;
}
