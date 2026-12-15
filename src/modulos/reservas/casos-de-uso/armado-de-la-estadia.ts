import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { ES_UUID } from "./comun";
import type { TxDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

/** Lo que pide quien carga o cambia el armado de una estadía: ambos opcionales (sin especificar); la cama no va sin armado. */
export type PedidoDeArmado = Readonly<{
  armadoId?: string | null | undefined;
  camaId?: string | null | undefined;
}>;

export type ArmadoElegido = Readonly<{ armadoId: string | null; camaId: string | null }>;

/** La forma del pedido (ids con forma de id y cama solo con armado), sin tocar la base. */
export function formaDelPedidoDeArmado(pedido: PedidoDeArmado): Resultado<null, ErrorDeReservas> {
  const armado = pedido.armadoId ?? null;
  const cama = pedido.camaId ?? null;
  if (armado !== null && (typeof armado !== "string" || !ES_UUID.test(armado))) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  if (cama !== null && (typeof cama !== "string" || !ES_UUID.test(cama))) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  if (cama !== null && armado === null) return err("CAMA_NO_OFRECIDA");
  return ok(null);
}

/**
 * El armado y la cama que quedan guardados: el armado tiene que existir y estar activo; la cama, estar ofrecida (activa) por ese armado y activa en el catálogo. Si el armado ofrece UNA sola
 * cama activa y no se pidió ninguna, el servidor la completa (el armado ya la define: «Single» → «Single»); si ofrece varias, queda sin especificar hasta que una persona elija. Nunca se deduce
 * entre varias. Sin armado, no hay nada que resolver.
 */
export async function resolverArmadoYCama(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  pedido: PedidoDeArmado,
): Promise<R<ArmadoElegido>> {
  const armadoId = pedido.armadoId ?? null;
  const camaPedida = pedido.camaId ?? null;
  if (armadoId === null) return ok({ armadoId: null, camaId: null });
  const { empresaId } = contexto;
  const armado = await tx.armados.armadoPorId(empresaId, armadoId);
  if (armado === null) return err("ARMADO_NO_ENCONTRADO");
  if (!armado.activo) return err("ARMADO_INACTIVO");
  const ofrecidas = (await tx.armados.camasDeLosArmados(empresaId)).filter(
    (c) => c.armadoId === armadoId && c.activa,
  );
  if (camaPedida !== null) {
    if (!ofrecidas.some((c) => c.camaId === camaPedida)) return err("CAMA_NO_OFRECIDA");
    const cama = await tx.armados.camaPorId(empresaId, camaPedida);
    if (cama === null) return err("CAMA_NO_ENCONTRADA");
    if (!cama.activa) return err("CAMA_INACTIVA");
    return ok({ armadoId, camaId: camaPedida });
  }
  if (ofrecidas.length === 1) {
    const unica = await tx.armados.camaPorId(empresaId, ofrecidas[0]?.camaId ?? "");
    if (unica !== null && unica.activa) return ok({ armadoId, camaId: unica.id });
  }
  return ok({ armadoId, camaId: null });
}

/** La habitación tiene que admitir el armado (la base lo vuelve a comprobar al confirmar). La habitación ya viene tomada `FOR UPDATE` por quien llama. */
export async function exigirQueLaHabitacionAdmita(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  habitacionId: string,
  armadoId: string | null,
): Promise<Resultado<null, "HABITACION_NO_ADMITE_ARMADO">> {
  if (armadoId === null) return ok(null);
  const admite = await tx.armados.bloquearArmadoDeLaHabitacion(
    contexto.empresaId,
    habitacionId,
    armadoId,
  );
  return admite !== null && admite.activa ? ok(null) : err("HABITACION_NO_ADMITE_ARMADO");
}
