import { createHash } from "node:crypto";

/**
 * La huella de un pedido de «Comprobantes de venta cargados»: sha256 (hex, 64 caracteres) del contenido en JSON, con las claves en orden fijo. Es una función pura del contenido (sin
 * reloj ni azar): el mismo pedido da siempre la misma huella y cualquier dato distinto da otra. Con la clave de idempotencia decide si un reintento es el mismo pedido (se devuelve lo hecho
 * sin escribir ni auditar) o una clave reutilizada con otro contenido. Los importes entran como texto decimal (ADR-006), nunca como `number`; la clave NO entra en la huella.
 */
export type CampoDeHuella = string | number | boolean | null | readonly CampoDeHuella[];

export function huellaDelPedido(campos: readonly CampoDeHuella[]): string {
  return createHash("sha256").update(JSON.stringify(campos)).digest("hex");
}
