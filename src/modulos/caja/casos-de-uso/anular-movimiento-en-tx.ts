import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeATexto } from "../../../primitivas/dinero/importe";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { Dato } from "../../../puertos/sin-secretos";
import {
  decidirAnulacion,
  movimientoAnulableDe,
  type EntradaDeAnulacion,
  type ErrorDeAnulacion,
} from "../dominio/anulacion";
import { sumarImportes } from "../dominio/importes";
import { decidirEgresoDeEfectivo, type ErrorDeEgresoDeEfectivo } from "../dominio/movimiento";
import type { MovimientoConSesion } from "../persistencia/repositorio-de-movimientos";
import { dejarConstancia } from "./comun";
import type { TxDeCaja } from "./contrato";

export type EntradaDeAnularMovimientoEnTx = Readonly<{
  /** El movimiento que se anula, ya leído en esta transacción y ya dentro del alcance de la persona. */
  original: MovimientoConSesion;
  /** La clave y la huella de LA anulación (las deriva quien llama: una por movimiento anulado). */
  claveDeIdempotencia: string;
  huella: string;
  motivo: string | null | undefined;
  /** `movimientos_caja.anular_de_otros` en la anulación genérica; `true` cuando quien llama ya exigió su propia acción (la devolución). */
  puedeAnularDeOtros: boolean;
  /** `true` solo desde `anularIngresoDeDinero`: ver `EntradaDeAnulacion.anulaUnIngresoDeDinero` (la única excepción a «nunca un cobro»). */
  anulaUnIngresoDeDinero?: boolean | undefined;
  /** Solo la anulación común: ver `EntradaDeAnulacion.desdeCaja`. */
  desdeCaja?: EntradaDeAnulacion["desdeCaja"];
  /** Lo que la constancia `MOVIMIENTO_ANULADO` suma a lo de siempre (por ejemplo, la devolución a la que pertenece el egreso). */
  constanciaExtra?: Readonly<Record<string, Dato>> | undefined;
}>;

/**
 * UNA sola manera de anular un movimiento de caja (e3 §3.2), en la transacción de quien llama y sin autorizar: el espejo exacto (mismo medio y cuenta, importe opuesto,
 * motivo obligatorio) con las reglas del dominio (`decidirAnulacion`: una sola vez, sesión abierta, nunca un cobro, de quién es) y su constancia `MOVIMIENTO_ANULADO` en la
 * misma transacción. Lo usan la anulación genérica (`anularMovimientoDeCaja`) y la de una devolución (`anularDevolucion`): la regla no se escribe dos veces. La idempotencia
 * (buscar por clave antes de llamar) es de quien llama. Previene: dos copias de la regla que difieren (la anulación de la devolución anulando lo que el genérico rechaza).
 * CERRADURA Y PISO DE CERO (PR-CAJ-6; DEC-CAJ-104): antes de decidir toma la sesión del original `FOR UPDATE` (siempre: dos anulaciones y un egreso a la vez se serializan) y mira el estado
 * de ESA sesión ya bloqueada; una sesión cerrada no se puede bloquear (la base no deja `UPDATE` sobre ella) y se rechaza igual por su estado. Si el espejo SACA efectivo (el original es plata
 * que entró en efectivo sin cuenta: un ingreso manual o un ajuste positivo) y dejaría el efectivo esperado de la sesión por debajo de cero, `CAJA_SIN_EFECTIVO_SUFICIENTE` y no escribe nada. Si el
 * espejo agrega efectivo o es de otro medio, no se mide. Previene: anular un ingreso cuya plata ya se gastó y dejar la caja mostrando plata que no tiene.
 * VÍNCULO (CCB-1; DEC-CVC-022): con `anulaUnIngresoDeDinero`, ya con la sesión bloqueada y antes de escribir, un cobro con vínculo vigente a un comprobante cargado se rechaza (`COBRO_CON_FACTURA_VINCULADA`):
 * primero se desvincula. Es la ÚNICA puerta por la que se anula un cobro, así que el chequeo vive acá y ningún camino futuro lo esquiva.
 */
export async function anularMovimientoEnTx(
  tx: TxDeCaja,
  contexto: ContextoOperativo,
  persona: PersonaId,
  entrada: EntradaDeAnularMovimientoEnTx & Readonly<{ anulaUnIngresoDeDinero: true }>,
): Promise<
  Resultado<
    Readonly<{ anulacionId: string }>,
    ErrorDeAnulacion | ErrorDeEgresoDeEfectivo | "COBRO_CON_FACTURA_VINCULADA"
  >
>;
export async function anularMovimientoEnTx(
  tx: TxDeCaja,
  contexto: ContextoOperativo,
  persona: PersonaId,
  entrada: EntradaDeAnularMovimientoEnTx & Readonly<{ anulaUnIngresoDeDinero?: false | undefined }>,
): Promise<
  Resultado<Readonly<{ anulacionId: string }>, ErrorDeAnulacion | ErrorDeEgresoDeEfectivo>
>;
export async function anularMovimientoEnTx(
  tx: TxDeCaja,
  contexto: ContextoOperativo,
  persona: PersonaId,
  entrada: EntradaDeAnularMovimientoEnTx,
): Promise<
  Resultado<
    Readonly<{ anulacionId: string }>,
    ErrorDeAnulacion | ErrorDeEgresoDeEfectivo | "COBRO_CON_FACTURA_VINCULADA"
  >
> {
  const { empresaId, ahora } = contexto;
  const { original } = entrada;
  // La cerradura ANTES de leer nada más de la sesión; el estado que se mira es el de la sesión ya bloqueada (una cerrada no se bloquea: `null`, y vale el estado leído).
  const bloqueada = await tx.sesiones.obtenerParaEgresar(empresaId, original.sesionId);
  const estadoDeLaSesion = bloqueada?.estado ?? original.estadoDeLaSesion;
  const espejo = decidirAnulacion({
    movimiento: movimientoAnulableDe(original),
    yaAnulado: (await tx.movimientos.anulacionDe(empresaId, original.id)) !== null,
    sesion: estadoDeLaSesion,
    actor: { personaId: persona, puedeAnularDeOtros: entrada.puedeAnularDeOtros },
    anulaUnIngresoDeDinero: entrada.anulaUnIngresoDeDinero,
    desdeCaja: entrada.desdeCaja,
    motivo: entrada.motivo,
  });
  if (!espejo.ok) return err(espejo.error);
  if (entrada.anulaUnIngresoDeDinero === true) {
    // CCB-1 (DEC-CVC-022): un cobro vinculado a un comprobante cargado NO se anula; primero se desvincula. Se mira con la sesión YA bloqueada `FOR UPDATE` (el vínculo toma la misma sesión `FOR SHARE`:
    // o se ve el vínculo acá o el vínculo ve la anulación) y antes de escribir nada. Sin el puerto, falla cerrado.
    if (tx.cobrosConVinculoVigente === undefined) {
      throw new Error("invariante rota: falta el puerto cobrosConVinculoVigente");
    }
    const vinculados = await tx.cobrosConVinculoVigente(empresaId, [original.id]);
    if (vinculados.has(original.id.toLowerCase())) return err("COBRO_CON_FACTURA_VINCULADA");
  }
  if (espejo.valor.importe.unidades < 0n) {
    // El espejo saca plata: se mide solo si sale del EFECTIVO sin cuenta (la regla del piso es del efectivo).
    const efectivo = await tx.mediosDePago.obtenerEfectivo(empresaId);
    if (efectivo === null) throw new Error("invariante rota: una sesión sin medio efectivo");
    if (espejo.valor.medioDePagoId === efectivo.id && espejo.valor.cuentaDeCobroId === null) {
      const delEfectivo = (await tx.movimientos.paraSumar(empresaId, original.sesionId)).filter(
        (m) => m.medioDePagoId === efectivo.id && m.cuentaDeCobroId === null,
      );
      const piso = decidirEgresoDeEfectivo(
        sumarImportes(delEfectivo.map((m) => m.importe)),
        espejo.valor.importe,
      );
      if (!piso.ok) return err(piso.error);
    }
  }
  const anulacionId = await tx.movimientos.insertar({
    empresa: empresaId,
    sesionId: original.sesionId,
    clase: espejo.valor.clase,
    medioDePagoId: espejo.valor.medioDePagoId,
    cuentaDeCobroId: espejo.valor.cuentaDeCobroId,
    importe: espejo.valor.importe,
    motivo: espejo.valor.motivo,
    anulaA: original.id,
    corrigeJornada: null,
    registradoEn: ahora,
    registradoPor: persona,
    claveDeIdempotencia: entrada.claveDeIdempotencia,
    huella: entrada.huella,
  });
  await dejarConstancia(tx, contexto, persona, {
    accion: "MOVIMIENTO_ANULADO",
    entidad: "movimiento_caja",
    entidadId: anulacionId,
    despues: {
      sesionId: original.sesionId,
      movimientoAnuladoId: original.id,
      clase: original.clase,
      importe: importeATexto(espejo.valor.importe),
      motivo: espejo.valor.motivo,
      ...(entrada.constanciaExtra ?? {}),
    },
  });
  return ok({ anulacionId });
}
