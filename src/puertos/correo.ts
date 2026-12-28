/**
 * Puerto `correo` (ADR-007): el envío de un mail es un efecto externo. Nunca se llama desde adentro
 * de una transacción: lo ejecuta el procesador de la cola de trabajos.
 *
 * Cada envío lleva una clave de idempotencia: el proveedor (si la admite) no manda dos veces el mismo
 * mensaje aunque se repita la llamada. Una repetición debe llevar EXACTAMENTE el mismo mensaje.
 */
export type MensajeDeCorreo = Readonly<{
  /** Una sola dirección de destino. */
  para: string;
  asunto: string;
  /** Texto plano. */
  texto: string;
  /** La misma información con formato, si la hay. */
  html?: string | undefined;
  /** A quién va la respuesta (`Reply-To`): una sola dirección. Sin esto, responde al remitente. */
  respondeA?: string | undefined;
  /** Con copia a (`Cc`): una sola dirección, la de quien pidió el envío. Sin esto no va copia. La dirección es un dato personal: nunca va a registros ni a la auditoría. */
  copiaA?: string | undefined;
  /** Archivos que viajan en el mail. Ver `TOPE_DE_ADJUNTOS_DE_CORREO_EN_BYTES`. */
  adjuntos?: readonly AdjuntoDeCorreo[] | undefined;
}>;

/** Un archivo adjunto de un mail: el contenido ya leído (el trabajo lo baja del almacén; el puerto no sabe de dónde viene). */
export type AdjuntoDeCorreo = Readonly<{
  nombre: string;
  tipoDeContenido: string;
  contenido: Uint8Array;
}>;

/**
 * Lo máximo que pesan los adjuntos de UN mail, sin codificar: el proveedor limita el mail a 40 MB DESPUÉS de pasar los archivos a Base64 (que pesa un tercio más), así que 28 MB crudos son ≈ 37,5 MB con margen.
 * Un mail que lo pasa se rechaza ANTES de enviar y no se manda incompleto.
 */
export const TOPE_DE_ADJUNTOS_DE_CORREO_EN_BYTES = 28 * 1024 * 1024;

export type ResultadoDeEnvio =
  | Readonly<{
      tipo: "ENVIADO";
      /** Identificador que dio el proveedor, si lo dio (sirve para diagnóstico). */
      idDelProveedor: string | null;
    }>
  | Readonly<{
      tipo: "FALLO";
      /** `true`: reintentar no sirve (por ejemplo, una dirección inválida). */
      definitivo: boolean;
      /** Sin secretos: ni claves, ni el enlace, ni el cuerpo del mensaje. */
      motivo: string;
    }>;

export interface Correo {
  /**
   * Envía el mensaje. Los fallos previstos (red, rechazo del proveedor) vuelven como `FALLO`; una
   * clave vacía es un defecto del llamador y lanza `RangeError`.
   */
  enviar(mensaje: MensajeDeCorreo, claveDeIdempotencia: string): Promise<ResultadoDeEnvio>;
}
