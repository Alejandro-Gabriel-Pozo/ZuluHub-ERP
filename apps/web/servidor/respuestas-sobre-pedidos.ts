import "server-only";

/** Un campo `pedido:<id>` con «SI» o «NO» por cada pregunta contestada. Otro valor no viaja: el servidor pide la respuesta. */
export function respuestasSobrePedidosDe(datos: FormData): Readonly<{
  delPedido?: { pedidoId: string; esElPago: boolean }[];
}> {
  const delPedido: { pedidoId: string; esElPago: boolean }[] = [];
  for (const [clave, valor] of datos.entries()) {
    if (!clave.startsWith("pedido:") || (valor !== "SI" && valor !== "NO")) continue;
    delPedido.push({ pedidoId: clave.slice("pedido:".length), esElPago: valor === "SI" });
  }
  return delPedido.length === 0 ? {} : { delPedido };
}
