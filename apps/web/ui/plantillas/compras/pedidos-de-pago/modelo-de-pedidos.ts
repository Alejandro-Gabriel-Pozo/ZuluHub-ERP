import type { TextosDePedidos } from "./textos-de-pedidos";

/** El modelo de vista de «Pedidos de pago»: puro. */
export type EstadoDelPedido = Readonly<{
  correo: "ENVIADO" | "EN_COLA" | "FALLO";
  anulado: boolean;
  cerrado: boolean;
}>;

/** «Anulado» manda sobre lo que pasó con el correo; «Cerrado» se suma a cualquiera de los dos. */
export function estadoDelPedido(p: EstadoDelPedido, t: TextosDePedidos): string {
  const base = p.anulado
    ? t.anulado
    : { ENVIADO: t.enviado, EN_COLA: t.sinEnviar, FALLO: t.noSePudoEnviar }[p.correo];
  return p.cerrado ? `${base} · ${t.cerrado}` : base;
}
