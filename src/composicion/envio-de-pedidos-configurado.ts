import { ErrorDeConfiguracion } from "../adaptadores/postgres/errores";

/**
 * Si el pedido de pago se puede mandar en este entorno: hace falta el correo (Resend) Y la recepción de las respuestas (DEC-COM-199). Se pregunta intentando armar las dos configuraciones: una sola regla, la de cada
 * una. Sin alguna, el envío no se ofrece ni se acepta (falla cerrado). Cualquier otra falla no se esconde.
 */
export function envioDePedidosConfigurado(armar: readonly (() => unknown)[]): boolean {
  try {
    for (const a of armar) a();
    return true;
  } catch (error) {
    if (error instanceof ErrorDeConfiguracion) return false;
    throw error;
  }
}
