/**
 * El motivo de la diferencia con el total del papel (COM-02b; DEC-COM-175), el mismo en las cinco pantallas que cargan un comprobante del proveedor. Puro: sin React ni servidor y SIN ninguna cuenta ni tope: si la diferencia pasa del tope lo dice el
 * SERVIDOR (`diferenciaDelTotal` de la cotización, o el rechazo `MOTIVO_DE_DIFERENCIA_REQUERIDO` al guardar) y la pantalla solo lo lee. El motivo vale para el CONTENIDO sobre el que se escribió (la huella de lo que entra en la cuenta: total del papel,
 * líneas o importes y percepciones): si ese contenido cambia, el motivo se descarta y el campo se vuelve a ocultar hasta que el servidor lo pida de nuevo, para no mandar un motivo que ya no corresponde.
 */
export type EstadoDeLaDiferencia = "IGUAL" | "REDONDEO" | "FUERA_DEL_TOPE";

/** El código público con el que el servidor avisa una diferencia fuera del tope (se confirma; el motivo es opcional). */
export const CODIGO_DEL_MOTIVO_REQUERIDO = "COMPRAS_DIFERENCIA_SIN_CONFIRMAR";

export type MotivoEscrito = Readonly<{
  /** Lo que escribió la persona, tal cual. */
  texto: string;
  /** La huella del contenido sobre el que se escribió (o se pidió); con otra huella el motivo está vacío. */
  sobre: string;
  /** El servidor ya lo pidió para este contenido (aunque la cotización todavía no lo avise). */
  pedidoPorElServidor: boolean;
}>;

export const MOTIVO_VACIO: MotivoEscrito = { texto: "", sobre: "", pedidoPorElServidor: false };

/** La huella de lo que entra en la cuenta: lo mismo que se manda a cotizar. `null` (todavía falta algo) es huella vacía. */
export const huellaDelContenido = (contenido: unknown): string =>
  contenido === null ? "" : JSON.stringify(contenido);

/** El motivo que vale hoy: el escrito si el contenido es el mismo; si cambió, uno vacío. */
export const motivoVigente = (motivo: MotivoEscrito, huella: string): MotivoEscrito =>
  motivo.sobre === huella ? motivo : { texto: "", sobre: huella, pedidoPorElServidor: false };

/** El campo se ve solo cuando hace falta: el servidor dice que la diferencia pasa del tope o ya lo pidió al guardar. Dentro del tope no aparece. */
export const elCampoSeVe = (
  motivo: MotivoEscrito,
  huella: string,
  estado: EstadoDeLaDiferencia | null,
  pideElServidor: boolean,
): boolean =>
  estado === "FUERA_DEL_TOPE" ||
  pideElServidor ||
  motivoVigente(motivo, huella).pedidoPorElServidor;

export const conElMotivoEscrito = (
  motivo: MotivoEscrito,
  huella: string,
  texto: string,
): MotivoEscrito => ({ ...motivoVigente(motivo, huella), texto });

export const conElMotivoPedido = (motivo: MotivoEscrito, huella: string): MotivoEscrito => ({
  ...motivoVigente(motivo, huella),
  pedidoPorElServidor: true,
});

/**
 * Lo que sale con el pedido: el motivo escrito si el campo se ve y no está en blanco; si no, nada (dentro del tope el servidor rechazaría un motivo, así que la pantalla nunca lo manda; uno vacío o de solo espacios tampoco).
 * Con `pideElServidor` en falso: al armar el pedido el rechazo ya quedó atrás y alcanza con el aviso `pedidoPorElServidor` del motivo.
 */
export function motivoQueSale(
  motivo: MotivoEscrito,
  huella: string,
  estado: EstadoDeLaDiferencia | null,
): string | null {
  if (!elCampoSeVe(motivo, huella, estado, false)) return null;
  const escrito = motivoVigente(motivo, huella).texto.trim();
  return escrito === "" ? null : escrito;
}

/** `true` si el error que devolvió el servidor es el pedido del motivo de la diferencia. */
export const esPedidoDelMotivo = (
  error: Readonly<{ codigo: string }> | null | undefined,
): boolean => error?.codigo === CODIGO_DEL_MOTIVO_REQUERIDO;
