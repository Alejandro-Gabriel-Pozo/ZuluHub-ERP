import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import { importeAJson, type ImporteJson } from "../../../primitivas/dinero/importe";
import { esUuidCanonico, type PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  claveDeLinea,
  decidirDevolucion,
  huellaDeLaDevolucionDeUnIngreso,
  validarLineasDeDevolucion,
  type ErrorDeDevolucion,
  type LineaDeDevolucion,
} from "../dominio/devolucion";
import { decidirPorHuella } from "../dominio/huella";
import { exigirClave, type ErrorDeClave } from "../dominio/idempotencia-de-operacion";
import { ORIGEN_DEL_MOVIMIENTO_DE_DINERO } from "../dominio/movimiento-de-dinero";
import { motivoObligatorio } from "../dominio/texto";
import type { ErrorAlEgresar } from "../egreso/contrato";
import { exigirOrigenSinVinculo } from "./cobranza-sin-vinculo";
import {
  escribirDevolucionDeIngresoEnTx,
  traducirErroresDeDevolucion,
  UNICAS_DE_LA_DEVOLUCION,
} from "./devolucion-en-tx";
import { exigirIngresoSinAsiento } from "./ingreso-sin-asiento";
import {
  exigirAlcance,
  prepararCaso,
  repetirSiOtroGano,
  REINTENTOS_EN_LA_SESION_DE_CAJA,
} from "./comun";
import type { DependenciasDeCaja, TxDeCaja } from "./contrato";
import { DECLARACIONES } from "./declaraciones";

export type EntradaDeDevolverIngresoDeDinero = Readonly<{
  /** La genera la pantalla al abrir el formulario: repetir el pedido (doble clic, reintento de red) no devuelve la plata dos veces. */
  claveDeIdempotencia: string;
  /** La caja abierta de donde sale la plata. La sucursal sale de la caja, nunca de la pantalla. */
  cajaId: string;
  /** El ingreso que se devuelve (el `movimientoDeDineroId` que devolvió `registrarIngresoDeDinero`). */
  ingresoId: string;
  /** El medio por el que sale la plata: cualquiera activo de la empresa (DEC-CAJ-122), con su cuenta de cobro si el medio la pide. */
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  /** Hasta lo que queda por devolver del ingreso. */
  importe: ImporteJson;
  motivo: string;
  /** C10: lo que la persona confirmó (`caja.efectivo_negativo`). No entra en la huella de idempotencia. */
  confirmaciones?: readonly string[] | undefined;
}>;

export type SalidaDeDevolverIngresoDeDinero = Readonly<{
  /** El pedido de devolución, para anularlo con `anularDevolucion` (es el id del acto: una devolución de un ingreso tiene un solo acto). */
  devolucionId: string;
  /** El acto de la devolución (sentido SALIDA, categoría DEVOLUCION_DE_UN_COBRO, `devuelve_a` = el ingreso). */
  movimientoDeDineroId: string;
  /** Su egreso de caja. */
  movimientoId: string;
  /** Lo que todavía se puede devolver del ingreso, ya descontado este pedido. */
  quedaPorDevolver: ImporteJson;
  /** `true`: ya se había hecho con esta clave; no se escribió nada. */
  yaExistia: boolean;
}>;

type ErrorPropio =
  | ErrorDeClave
  | ErrorDeDevolucion
  | ErrorAlEgresar
  | "CAJA_NO_ENCONTRADA"
  | "INGRESO_NO_ENCONTRADO"
  | "INGRESO_DE_OTRA_SUCURSAL"
  | "INGRESO_YA_ANULADO"
  | "SIN_COBRO_PARA_DEVOLVER"
  /** T1b (DEC-CCL-013): el ingreso respalda una cobranza a cuenta del cliente: no se devuelve por esta puerta. */
  | "INGRESO_DE_CUENTA_CORRIENTE"
  /** DEC-CVC-029: un cobro del ingreso sigue vinculado a un comprobante de venta cargado: primero se desvincula. */
  | "COBRO_CON_FACTURA_VINCULADA"
  | "CLAVE_REUTILIZADA";

export type ErrorAlDevolverIngresoDeDinero =
  ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance | ErrorDePersistencia;

/**
 * El cuerpo de devolver un ingreso de dinero, en la transacción de quien llama (M2). La usan la puerta de Caja (`devolverIngresoDeDinero`) y el módulo que devuelve dentro de una operación más
 * grande (cancelar una reserva con seña): si lo que sigue en esa transacción falla, la devolución no existe.
 *
 * CONTRATO de quien llama:
 * - NO autoriza: exige ANTES `devoluciones.registrar`, que la empresa opere y que `persona` sea la del contexto. El alcance de la sucursal sí se valida acá.
 * - La transacción es `serializable` (si no, excepción) y se abre con `reintentos: REINTENTOS_EN_LA_SESION_DE_CAJA` o más.
 * - Un error devuelto obliga a revertir la transacción entera. El resultado de la transacción se pasa por `traducirErroresDeDevolucion` y se corre con `repetirSiOtroGano` sobre `UNICAS_DE_LA_DEVOLUCION`.
 * - `desdeElLibro: true` saltea el control Caja↔libro (DEC-CCL-013, DEC-CAJ-126): SOLO si quien llama ajusta la cuenta del cliente (imputa o revierte el asiento) en ESTA MISMA transacción.
 *   Ni Caja ni la base pueden comprobarlo: es la única obligación que queda del lado de quien llama.
 */
export async function devolverIngresoDeDineroEnTx(
  tx: TxDeCaja,
  contexto: ContextoOperativo,
  persona: PersonaId,
  entrada: EntradaDeDevolverIngresoDeDinero,
  opciones: Readonly<{ desdeElLibro: boolean }>,
): Promise<Resultado<SalidaDeDevolverIngresoDeDinero, ErrorPropio | ErrorDeAlcance>> {
  const { empresaId } = contexto;
  if ((await tx.cobros.aislamientoDeLaTransaccion()) !== "serializable") {
    throw new Error("devolverIngresoDeDineroEnTx solo corre en una transacción serializable");
  }
  if (!esUuidCanonico(entrada.cajaId)) return err("CAJA_NO_ENCONTRADA");
  const caja = await tx.cajas.obtener(empresaId, entrada.cajaId);
  if (caja === null) return err("CAJA_NO_ENCONTRADA");
  const alcance = await exigirAlcance(tx, contexto, caja.sucursalId);
  if (!alcance.ok) return alcance;
  const clave = exigirClave(entrada.claveDeIdempotencia);
  if (!clave.ok) return clave;
  const motivo = motivoObligatorio(entrada.motivo);
  if (!motivo.ok) return motivo;
  const forma = validarLineasDeDevolucion([
    {
      medioDePagoId: entrada.medioDePagoId,
      cuentaDeCobroId: entrada.cuentaDeCobroId,
      importe: entrada.importe,
    },
  ]);
  if (!forma.ok) return forma;
  const linea = forma.valor.lineas[0] as LineaDeDevolucion;
  if (!esUuidCanonico(entrada.ingresoId)) return err("INGRESO_NO_ENCONTRADO");

  const claveDelActo = claveDeLinea(clave.valor, 1);
  const huella = huellaDeLaDevolucionDeUnIngreso({
    ingresoId: entrada.ingresoId,
    cajaId: entrada.cajaId,
    linea,
    motivo: motivo.valor,
  });
  const quedaPorDevolver = async () =>
    importeAJson(
      await tx.movimientosDeDinero.devolvibleDeOrigen(
        empresaId,
        ORIGEN_DEL_MOVIMIENTO_DE_DINERO,
        entrada.ingresoId,
      ),
    );
  const previa = await tx.movimientosDeDinero.porClave(empresaId, claveDelActo);
  if (previa !== null) {
    if (decidirPorHuella(previa.huella, huella) === "CLAVE_REUTILIZADA") {
      return err("CLAVE_REUTILIZADA");
    }
    if (previa.movimientoId === null) {
      throw new Error("invariante rota: una devolución sin su egreso");
    }
    return ok({
      devolucionId: previa.id,
      movimientoDeDineroId: previa.id,
      movimientoId: previa.movimientoId,
      quedaPorDevolver: await quedaPorDevolver(),
      yaExistia: true,
    });
  }

  // El ingreso: de otra empresa no existe (RLS y la consulta por empresa); una salida no es un ingreso; de otra sucursal no sale de esta caja (la base también lo exige).
  const ingreso = await tx.movimientosDeDinero.obtener(empresaId, entrada.ingresoId);
  if (ingreso === null || ingreso.sentido !== "ENTRADA") return err("INGRESO_NO_ENCONTRADO");
  if (ingreso.sucursalId !== caja.sucursalId) return err("INGRESO_DE_OTRA_SUCURSAL");
  // T1b (DEC-CCL-013): el ingreso de una cobranza a cuenta solo se devuelve ajustando el libro en la misma transacción (`desdeElLibro`); si no, la cuenta seguiría mostrándolo cobrado.
  if (!opciones.desdeElLibro) {
    const sinAsiento = await exigirIngresoSinAsiento(tx, contexto, ingreso.id);
    if (!sinAsiento.ok) return sinAsiento;
  }

  // Las sesiones del ingreso y de la caja `FOR UPDATE` (en orden) y el vínculo con un comprobante cargado, ANTES de medir lo devolvible.
  const sinVinculo = await exigirOrigenSinVinculo(tx, contexto, entrada.cajaId, {
    tipo: ORIGEN_DEL_MOVIMIENTO_DE_DINERO,
    id: ingreso.id,
  });
  if (!sinVinculo.ok) return sinVinculo;

  const devolvible = await tx.movimientosDeDinero.devolvibleDeOrigen(
    empresaId,
    ORIGEN_DEL_MOVIMIENTO_DE_DINERO,
    ingreso.id,
  );
  if (devolvible.unidades <= 0n) {
    return err(
      (await ingresoAnulado(tx, contexto, ingreso.id))
        ? "INGRESO_YA_ANULADO"
        : "SIN_COBRO_PARA_DEVOLVER",
    );
  }
  const decidida = decidirDevolucion({ devolvible, lineas: [entrada] });
  if (!decidida.ok) return decidida;

  const escrita = await escribirDevolucionDeIngresoEnTx(tx, contexto, persona, {
    cajaId: entrada.cajaId,
    sucursalDeLaCaja: caja.sucursalId,
    ingresoId: ingreso.id,
    claveDelActo,
    huella,
    motivo: motivo.valor,
    linea,
    confirmaciones: entrada.confirmaciones ?? [],
  });
  if (!escrita.ok) return escrita;
  return ok({
    devolucionId: escrita.valor.movimientoDeDineroId,
    ...escrita.valor,
    quedaPorDevolver: await quedaPorDevolver(),
    yaExistia: false,
  });
}

/**
 * Devolver toda o parte de un ingreso de dinero sin ticket (T1a, PR-D1; plan v3 de Reservas, revisión 3 del dueño 14/12/2026): un PAGO al cliente que sale de la caja abierta de quien
 * devuelve, por cualquier medio, atado al ingreso original. En UNA transacción serializable, con el orden fijo: guard `devoluciones.registrar` (DEC-VEN-004, DEC-CAJ-122) y que la empresa
 * opere, la caja y el alcance de su sucursal, validación (clave, motivo, línea), idempotencia por clave y huella ANTES de mirar el estado (repetir devuelve lo hecho aunque el tope se haya
 * consumido con él mismo; otra huella → `CLAVE_REUTILIZADA`), el ingreso (existe en la empresa, es una ENTRADA, es de la sucursal de la caja), las sesiones del ingreso y de la caja
 * `FOR UPDATE` y el vínculo con un comprobante cargado (DEC-CVC-029), lo devolvible (ayuda temprana) y recién entonces el egreso y su acto. La CERRADURA real es la base: el alta del acto
 * bloquea la entrada y rechaza `devolucion_supera_lo_cobrado` (dos devoluciones a la vez que juntas pasan lo cobrado: entra una). Sin turno abierto en la caja, rechaza (revisión 3: no hay
 * camino alternativo). El mismo día también se puede anular el ingreso; este caso de uso no lo prohíbe.
 */
export function armarDevolverIngresoDeDinero({ transacciones, reglas }: DependenciasDeCaja) {
  return async function devolverIngresoDeDinero(
    contexto: ContextoOperativo,
    entrada: EntradaDeDevolverIngresoDeDinero,
  ): Promise<Resultado<SalidaDeDevolverIngresoDeDinero, ErrorAlDevolverIngresoDeDinero>> {
    const ejecutar = () =>
      transacciones.ejecutar(
        { contexto, reintentos: REINTENTOS_EN_LA_SESION_DE_CAJA },
        async (
          tx,
        ): Promise<
          Resultado<
            SalidaDeDevolverIngresoDeDinero,
            ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance
          >
        > => {
          const previo = await prepararCaso(
            tx,
            contexto,
            reglas,
            DECLARACIONES.devolverIngresoDeDinero.accion,
          );
          if (!previo.ok) return previo;
          return devolverIngresoDeDineroEnTx(tx, contexto, previo.valor.persona, entrada, {
            // La puerta de Caja NUNCA devuelve el ingreso de una cuenta corriente (DEC-CCL-013): fijo, no sale de la entrada.
            desdeElLibro: false,
          });
        },
      );
    return traducirErroresDeDevolucion(await repetirSiOtroGano(ejecutar, UNICAS_DE_LA_DEVOLUCION));
  };
}

/** Un ingreso está anulado cuando todos sus cobros tienen su anulación espejo (se anula entero o nada: `anularIngresoDeDinero`). */
async function ingresoAnulado(
  tx: TxDeCaja,
  contexto: ContextoOperativo,
  ingresoId: string,
): Promise<boolean> {
  const cobros = await tx.cobros.deOrigen(contexto.empresaId, {
    tipo: ORIGEN_DEL_MOVIMIENTO_DE_DINERO,
    id: ingresoId,
  });
  if (cobros.length === 0) return false;
  for (const cobro of cobros) {
    if ((await tx.movimientos.anulacionDe(contexto.empresaId, cobro.cobroId)) === null)
      return false;
  }
  return true;
}
