/**
 * El modelo de «Registrar diferencia» de un día cerrado: lo que se escribió y lo que viaja, sin React ni servidor. El dinero es TEXTO decimal sin signo; el signo lo pone el servidor según sea sobrante
 * o faltante.
 */
export type SentidoDeLaDiferencia = "SOBRANTE" | "FALTANTE";

export type ValoresDeLaDiferencia = Readonly<{
  sesionId: string;
  sentido: SentidoDeLaDiferencia | "";
  medioDePagoId: string;
  cuentaDeCobroId: string;
  importe: string;
  motivo: string;
}>;

/** La hoja vacía; con una sola caja ese día, ya elegida. */
export const diferenciaVacia = (
  cajas: readonly Readonly<{ sesionId: string }>[],
): ValoresDeLaDiferencia => ({
  sesionId: cajas.length === 1 ? (cajas[0]?.sesionId ?? "") : "",
  sentido: "",
  medioDePagoId: "",
  cuentaDeCobroId: "",
  importe: "",
  motivo: "",
});

const ES_IMPORTE_POSITIVO = /^(?!0+(\.0+)?$)[0-9]+(\.[0-9]{1,2})?$/;

/** Si hay con qué enviar (es solo una ayuda: el servidor decide al enviar). */
export const puedeRegistrarLaDiferencia = (v: ValoresDeLaDiferencia): boolean =>
  v.sesionId !== "" &&
  v.sentido !== "" &&
  v.medioDePagoId !== "" &&
  ES_IMPORTE_POSITIVO.test(v.importe) &&
  v.motivo.trim() !== "";

/** El pedido sin la clave (la agrega el botón): la empresa, la persona y la sucursal las pone el servidor. */
export const armarElPedidoDeLaDiferencia = (fechaDeNegocio: string, v: ValoresDeLaDiferencia) => ({
  fechaDeNegocio,
  sesionId: v.sesionId,
  medioDePagoId: v.medioDePagoId,
  cuentaDeCobroId: v.cuentaDeCobroId === "" ? null : v.cuentaDeCobroId,
  sentido: v.sentido,
  importe: v.importe,
  motivo: v.motivo,
});
