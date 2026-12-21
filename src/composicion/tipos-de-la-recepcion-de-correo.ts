import type { AutenticidadDeRespuesta, ErrorDeLaIngesta } from "../modulos/compras/publico";

/** Los tipos de la recepción de un correo de respuesta (tramo 4): los comparten la recepción (`respuestas-de-pedidos.ts`) y el webhook (`correo-recibido.ts`). Sin lógica: nada que mutar. */
export type CorreoRecibido = Readonly<{
  emailId: string;
  /** Las direcciones a las que iba el correo (tal como las informa Resend). */
  para: readonly string[];
  de: string;
  asunto: string | null;
  cuerpo: string | null;
  /** La verificación DMARC del correo (solo etiqueta); sin dato, DESCONOCIDA. */
  autenticidad?: AutenticidadDeRespuesta;
  recibidaEn: Date;
}>;

export type MotivoDeDescarte =
  "SIN_DIRECCION_DE_RESPUESTA" | "TOKEN_DESCONOCIDO" | "PEDIDO_CERRADO" | "CORREO_ILEGIBLE";

export type ResultadoDeLaRecepcion =
  | Readonly<{ tipo: "RECIBIDA"; estado: "ASIGNADA" | "SIN_ASIGNAR"; yaExistia: boolean }>
  | Readonly<{ tipo: "DESCARTADA"; motivo: MotivoDeDescarte }>;

/** Lo único que NO se descarta: una caída de la base (la ruta contesta 5xx y Resend reintenta; repetir es seguro por la idempotencia). */
export type ErrorDeLaRecepcion = Extract<ErrorDeLaIngesta, "BASE_NO_DISPONIBLE">;
