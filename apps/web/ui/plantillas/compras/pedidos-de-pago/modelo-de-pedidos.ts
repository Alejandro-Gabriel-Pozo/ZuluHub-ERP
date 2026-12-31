import type { TextosDePedidos } from "./textos-de-pedidos";

/** El modelo de vista de «Pedidos de pago»: puro. */
export type EstadoDelPedido = Readonly<{
  correo: "ENVIADO" | "EN_COLA" | "FALLO" | "REBOTADO" | "SIN_ENVIAR" | "OTRO_MEDIO";
  paraResolver: boolean;
  anulado: boolean;
  cerrado: boolean;
}>;

/** «Anulado» manda sobre lo que pasó con el correo; «Para resolver» (la cuenta que salió tiene un problema) y «Cerrado» se suman. */
export function estadoDelPedido(p: EstadoDelPedido, t: TextosDePedidos): string {
  const base = p.anulado
    ? t.anulado
    : {
        ENVIADO: t.enviado,
        EN_COLA: t.pendienteDeEnviar,
        FALLO: t.noSePudoEnviar,
        REBOTADO: t.noSePudoEnviar,
        SIN_ENVIAR: t.noVaPorCorreo,
        OTRO_MEDIO: t.porOtroMedio,
      }[p.correo];
  return [base, p.paraResolver ? t.paraResolver : null, p.cerrado ? t.cerrado : null]
    .filter((x) => x !== null)
    .join(" · ");
}
