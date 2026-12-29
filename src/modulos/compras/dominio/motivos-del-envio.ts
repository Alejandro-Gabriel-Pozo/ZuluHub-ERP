/**
 * Por qué el correo de un pedido de pago no salió. El envío GUARDA el texto en su constancia (`envio_de_pedido.motivo`) y la pantalla necesita saber cuál es para decirlo con su texto aprobado: las dos puntas
 * salen de acá, una sola vez. Los textos guardados no se cambian: las constancias viejas dejarían de reconocerse.
 */
export const MOTIVOS_DEL_ENVIO = {
  PEDIDO_ANULADO: "El pedido se anuló antes de enviarse",
  PROVEEDOR_DE_CORREO: "El proveedor de correo no pudo enviarlo",
  SE_REINTENTA: "El envío falló y se reintenta",
  ARCHIVOS: "No se pudieron leer los archivos del pedido",
  FACTURA_ANULADA: "Una factura del pedido se anuló antes de enviarse",
  DEUDA_CAMBIADA: "Lo que se debe de una factura del pedido cambió antes de enviarse",
  SIN_DATOS: "La cuenta del proveedor dejó de estar confirmada antes de enviar los datos",
} as const;

export type CausaDelEnvio = keyof typeof MOTIVOS_DEL_ENVIO;

/** La causa de una constancia, o `null` si no guardó motivo (un envío que salió, datos viejos) o uno que no es de esta lista: entonces no se dice nada. */
export function causaDelEnvio(motivo: string | null): CausaDelEnvio | null {
  const causas = Object.keys(MOTIVOS_DEL_ENVIO) as CausaDelEnvio[];
  return causas.find((causa) => MOTIVOS_DEL_ENVIO[causa] === motivo) ?? null;
}
