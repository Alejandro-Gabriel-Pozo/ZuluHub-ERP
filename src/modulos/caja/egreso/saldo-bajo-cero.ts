import {
  decidirControl,
  registroDeExcepcion,
  type ErrorDeControl,
  type ExcepcionDeControl,
} from "../../../capacidades/controles/decision";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeATexto, sumar, type Importe } from "../../../primitivas/dinero/importe";
import { sucursalId, type PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { dejarConstancia } from "../casos-de-uso/comun";
import type { TxDeCaja } from "../casos-de-uso/contrato";
import { sumarImportes } from "../dominio/importes";
import { decidirEgresoDeEfectivo, type ErrorDeEgresoDeEfectivo } from "../dominio/movimiento";
import { conteoCiegoEncendido } from "../persistencia/lectura-del-conteo-ciego";

export const CONTROL_DE_EFECTIVO_NEGATIVO = "caja.efectivo_negativo" as const;

/** El aviso viaja con cuánto quedaría la caja: la pantalla lo muestra antes de «Registrar igual». Con el conteo ciego no viaja el importe: de él se deduce lo esperado (DEC-AUD-017). */
export type AvisoDeEfectivoNegativo = ErrorDeControl<typeof CONTROL_DE_EFECTIVO_NEGATIVO> &
  Readonly<{ parametros?: Readonly<{ saldo: string }> }>;

export type ExcepcionDeEfectivoNegativo = ExcepcionDeControl<typeof CONTROL_DE_EFECTIVO_NEGATIVO>;

/**
 * Qué pasa con un egreso en efectivo que puede dejar la caja bajo cero (C10; dueño, 29/12). La regla sigue siendo `decidirEgresoDeEfectivo`; acá decide QUIÉN LLAMA qué hacer cuando no pasa:
 * sin `confirmaciones` (lo de siempre, denegar por defecto: caja fuerte, anulaciones, compras) se bloquea; con ellas (salida de dinero, egreso manual, devoluciones) rige el control `caja.efectivo_negativo`.
 * Se llama con la sesión ya bloqueada `FOR UPDATE`. Devuelve la excepción a auditar en la misma transacción, o `null` si la caja no queda en negativo.
 */
export async function decidirSaldoDelEgreso(
  tx: TxDeCaja,
  contexto: ContextoOperativo,
  e: Readonly<{
    sucursalId: string;
    esperadoAntes: Importe;
    /** Con signo: negativo. */
    egreso: Importe;
    confirmaciones: readonly string[] | undefined;
  }>,
): Promise<
  Resultado<ExcepcionDeEfectivoNegativo | null, ErrorDeEgresoDeEfectivo | AvisoDeEfectivoNegativo>
> {
  const piso = decidirEgresoDeEfectivo(e.esperadoAntes, e.egreso);
  if (piso.ok) return ok(null);
  if (e.confirmaciones === undefined) return piso;
  const nivel = await tx.niveles.nivel(
    CONTROL_DE_EFECTIVO_NEGATIVO,
    { empresaId: contexto.empresaId, sucursalId: sucursalId(e.sucursalId) },
    true,
  );
  const decision = decidirControl(
    CONTROL_DE_EFECTIVO_NEGATIVO,
    nivel,
    e.confirmaciones.filter(
      (c): c is typeof CONTROL_DE_EFECTIVO_NEGATIVO => c === CONTROL_DE_EFECTIVO_NEGATIVO,
    ),
  );
  if (decision.ok) return ok(decision.valor);
  if (await conteoCiegoEncendido(tx, contexto.empresaId)) return err(decision.error);
  return err({
    ...decision.error,
    parametros: { saldo: importeATexto(sumar(e.esperadoAntes, e.egreso)) },
  });
}

/** Quién siguió aunque la caja quedara en negativo, sobre qué movimiento y con qué nivel: en la MISMA transacción que el egreso. */
export async function dejarConstanciaDelSaldo(
  tx: TxDeCaja,
  contexto: ContextoOperativo,
  persona: PersonaId,
  movimientoId: string,
  excepcion: ExcepcionDeEfectivoNegativo | null,
): Promise<void> {
  if (excepcion === null) return;
  const registro = registroDeExcepcion(excepcion, {
    entidad: "movimiento_caja",
    entidadId: movimientoId,
  });
  await dejarConstancia(tx, contexto, persona, {
    accion: registro.accion,
    entidad: "movimiento_caja",
    entidadId: registro.entidadId,
    despues: registro.despues,
  });
}

/**
 * Corregir el medio de un cobro puede sacar efectivo de la caja abierta y dejar lo esperado bajo cero (0267). No se traba: queda el mismo registro de excepción que dejan los egresos (sale en
 * «Para revisar»), sin aviso aceptado porque la pantalla no pregunta. Se llama después de insertar la corrección, en la misma transacción; el que llama sabe que la caja no está cerrada.
 */
export async function dejarConstanciaSiLaCorreccionDejaNegativo(
  tx: TxDeCaja,
  contexto: ContextoOperativo,
  persona: PersonaId,
  e: Readonly<{ sucursalId: string; sesionId: string; correccionId: string }>,
): Promise<void> {
  const efectivo = await tx.mediosDePago.obtenerEfectivo(contexto.empresaId);
  if (efectivo === null) throw new Error("invariante rota: una sesión sin medio efectivo");
  const esperado = (await tx.movimientos.paraSumar(contexto.empresaId, e.sesionId)).filter(
    (m) => m.medioDePagoId === efectivo.id && m.cuentaDeCobroId === null,
  );
  if (sumarImportes(esperado.map((m) => m.importe)).unidades >= 0n) return;
  const nivel = await tx.niveles.nivel(
    CONTROL_DE_EFECTIVO_NEGATIVO,
    { empresaId: contexto.empresaId, sucursalId: sucursalId(e.sucursalId) },
    true,
  );
  const registro = registroDeExcepcion(
    { control: CONTROL_DE_EFECTIVO_NEGATIVO, nivel, confirmado: false },
    { entidad: "correccion_de_medio", entidadId: e.correccionId },
  );
  await dejarConstancia(tx, contexto, persona, {
    accion: registro.accion,
    entidad: "correccion_de_medio",
    entidadId: registro.entidadId,
    despues: registro.despues,
  });
}
