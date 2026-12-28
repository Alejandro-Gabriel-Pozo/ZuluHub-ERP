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

/** Por cada factura que la pantalla mostraba, `visto:<id>` = «lo que debía|pagos ya imputados»; y si ya se vio el aviso de otro pago, `registrarIgual`. */
export function loQueSeVioDe(datos: FormData): Readonly<{
  vistas?: { comprobanteId: string; pendiente: string; pagos: string[] }[];
  registrarIgual?: true;
}> {
  const vistas: { comprobanteId: string; pendiente: string; pagos: string[] }[] = [];
  for (const [clave, valor] of datos.entries()) {
    if (!clave.startsWith("visto:") || typeof valor !== "string") continue;
    const [pendiente = "", pagos = ""] = valor.split("|");
    vistas.push({
      comprobanteId: clave.slice("visto:".length),
      pendiente,
      pagos: pagos === "" ? [] : pagos.split(","),
    });
  }
  return {
    ...(vistas.length === 0 ? {} : { vistas }),
    ...(datos.get("registrarIgual") === "SI" ? { registrarIgual: true as const } : {}),
  };
}
