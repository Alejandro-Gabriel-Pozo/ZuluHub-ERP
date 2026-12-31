/**
 * Los datos que entran y salen del repositorio de los pedidos de pago (0196), aparte de `repositorio-de-pedidos.ts` para que ese archivo no pase el tope de líneas. Solo tipos: no hay lógica acá.
 */
import type { PersonaId } from "../../../primitivas/identificadores/marca";

export type DestinatarioVigente = Readonly<{ version: number; direccion: string }>;

export type LineaDePedido = Readonly<{
  comprobanteId: string;
  /** Texto decimal con dos decimales: lo que se pide pagar de esa factura. */
  importe: string;
}>;

export type ArchivoDePedido = Readonly<{ adjuntoId: string; tamanoEnBytes: number }>;

export type PedidoGuardado = Readonly<{
  id: string;
  /** `null` solo en el espejo (la anulación). */
  numero: number | null;
  proveedorId: string;
  nota: string | null;
  /** `null` = se armó sin mandarlo por correo (0336). */
  destinatario: string | null;
  /** El secreto de la dirección de respuesta: solo lo lee el trabajo que arma el mail. Nunca va a una pantalla, a un registro ni a la auditoría. */
  tokenDeRespuesta: string | null;
  total: string;
  claveDeIdempotencia: string;
  huella: string;
  anulaA: string | null;
  motivoDeAnulacion: string | null;
  registradoPor: string;
  registradoEn: Date;
}>;

export type PedidoNuevo = Readonly<{
  proveedorId: string;
  nota: string | null;
  /** `null` = se armó sin mandarlo por correo (0336). */
  destinatario: string | null;
  tokenDeRespuesta: string;
  total: string;
  claveDeIdempotencia: string;
  huella: string;
  registradoPor: PersonaId;
  lineas: readonly LineaDePedido[];
  archivos: readonly ArchivoDePedido[];
}>;

export type ReenvioGuardado = Readonly<{
  numeroDeEnvio: number;
  /** `REBOTE`: el anterior no llegó. `DATOS_DE_TRANSFERENCIA`: el pedido salió con «CBU pendiente» y ahora van los datos. */
  motivo: "REBOTE" | "DATOS_DE_TRANSFERENCIA";
  destinatario: string;
}>;

export type EnvioRegistrado = Readonly<{
  intento: number;
  /** 1 el primero; 2 en adelante, reenvíos tras un rebote. */
  numeroDeEnvio: number;
  /** El asunto con el que salió (solo en los enviados). */
  asunto: string | null;
  resultado: "ENVIADO" | "FALLO_DEFINITIVO" | "FALLO_REINTENTABLE";
  idDelProveedor: string | null;
  messageId: string | null;
  motivo: string | null;
  registradoEn: Date;
}>;

export type EnvioNuevo = Readonly<{
  pedidoId: string;
  asunto?: string | null;
  numeroDeEnvio: number;
  resultado: "ENVIADO" | "FALLO_DEFINITIVO" | "FALLO_REINTENTABLE";
  idDelProveedor: string | null;
  messageId: string | null;
  motivo: string | null;
}>;

/** Los filtros de la lista: solo vigentes (sin espejo) o todos, y un proveedor. */
export type FiltroDePedidos = Readonly<{ proveedorId?: string | undefined; limite: number }>;
