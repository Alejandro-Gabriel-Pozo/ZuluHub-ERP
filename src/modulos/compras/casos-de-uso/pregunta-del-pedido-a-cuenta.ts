import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { esUuid } from "../dominio/identificadores";
import type { TxDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";

/**
 * «¿Este pago es el del pedido…?» en un PAGO A CUENTA (dueño, 25/12/2026): la misma pregunta que al pagar una factura entera, una por cada pedido activo cuyas facturas el pago imputa. Qué imputa lo decide el libro, así que
 * se exige DESPUÉS de asentarlo y dentro de la misma transacción: sin la respuesta, no queda nada escrito. Los pedidos se bloquean antes (el mismo bloqueo de anularlos) y en orden por id.
 */
export type RespuestaSobreUnPedido = Readonly<{ pedidoId: string; esElPago: boolean }>;

/** Lista cerrada: ids válidos y un pedido una sola vez. Ordenada, para que la huella no dependa del orden en que llegó. */
export function leerRespuestasSobrePedidos(
  crudo: readonly RespuestaSobreUnPedido[] | undefined,
): Resultado<readonly RespuestaSobreUnPedido[], "IDENTIFICADOR_INVALIDO"> {
  const respuestas = crudo ?? [];
  const ids = respuestas.map((r) => r.pedidoId);
  if (!ids.every(esUuid) || new Set(ids).size !== ids.length) return err("IDENTIFICADOR_INVALIDO");
  return ok([...respuestas].sort((a, b) => a.pedidoId.localeCompare(b.pedidoId)));
}

/** El pedido activo de cada factura candidata, ya bloqueado. Una respuesta sobre un pedido que no es ninguno de esos es que algo cambió. */
export async function pedidosActivosBloqueados(
  tx: TxDeCompras,
  empresaId: EmpresaId,
  comprobantes: readonly string[],
  respuestas: readonly RespuestaSobreUnPedido[],
): Promise<Resultado<ReadonlyMap<string, string>, ErrorDeCompras>> {
  const porFactura = new Map<string, string>();
  for (const id of comprobantes) {
    const pedidoId = await tx.pedidosDePago.pedidoVigenteDeLaFactura(empresaId, id);
    if (pedidoId !== null) porFactura.set(id, pedidoId);
  }
  const activos = [...new Set(porFactura.values())].sort();
  for (const pedidoId of activos) await tx.pedidosDePago.bloquearElPedido(empresaId, pedidoId);
  // Con el bloqueo tomado, los anulados mientras tanto ya no cuentan.
  for (const pedidoId of activos) {
    if ((await tx.pedidosDePago.espejoDe(empresaId, pedidoId)) === null) continue;
    for (const [factura, suyo] of porFactura) if (suyo === pedidoId) porFactura.delete(factura);
  }
  const vigentes = new Set(porFactura.values());
  if (respuestas.some((r) => !vigentes.has(r.pedidoId))) return err("PAGO_EL_PEDIDO_CAMBIO");
  return ok(porFactura);
}

/** Exige la respuesta por cada pedido que el pago imputó y la guarda con la factura, quién y cuándo. */
export async function anotarRespuestasDelPagoACuenta(
  tx: TxDeCompras,
  empresaId: EmpresaId,
  datos: Readonly<{
    pagoId: string;
    por: PersonaId;
    imputado: readonly Readonly<{ comprobanteId: string }>[];
    pedidos: ReadonlyMap<string, string>;
    respuestas: readonly RespuestaSobreUnPedido[];
  }>,
): Promise<Resultado<null, "PAGO_PIDE_RESPUESTA_DEL_PEDIDO">> {
  for (const comprobanteId of new Set(datos.imputado.map((i) => i.comprobanteId))) {
    const pedidoId = datos.pedidos.get(comprobanteId);
    if (pedidoId === undefined) continue;
    const respuesta = datos.respuestas.find((r) => r.pedidoId === pedidoId);
    if (respuesta === undefined) return err("PAGO_PIDE_RESPUESTA_DEL_PEDIDO");
    await tx.pedidosDePago.anotarRespuestaDelPagoACuenta(empresaId, {
      pagoId: datos.pagoId,
      comprobanteId,
      pedidoId,
      esDelPedido: respuesta.esElPago,
      por: datos.por,
    });
  }
  return ok(null);
}
