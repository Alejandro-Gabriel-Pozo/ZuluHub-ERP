import { emailDeContactoDesdeTexto } from "../../../primitivas/contacto/email";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";

/**
 * LA DIRECCIÓN A LA QUE SE PIDEN LOS PAGOS (Administración Central; 0196, DEC-COM-196). Normaliza y valida con la regla de correo de contacto (`emailDeContactoDesdeTexto`: recorte, minúsculas, hasta 254 caracteres,
 * sin blancos ni controles) Y con la lista de lo PERMITIDO que repite el CHECK de la base (`destinatario_direccion_ck`, `pedido_destinatario_ck`): solo ASCII imprimible a cada lado de la `@`. La base es más
 * estricta que la primitiva (rechaza «ñandú@hotel.com», que la primitiva acepta): este archivo valida lo mismo ANTES de insertar, así el rechazo es un error controlado y nunca un 23514 de la base. Una prueba de
 * integración compara este archivo con el CHECK. Previene: que una dirección con acento pase la validación del caso de uso y reviente en la base como un error genérico.
 */
const FORMA_PERMITIDA = /^[!-~]+@[!-~]+$/;

export type ErrorDeDestinatario = "DIRECCION_INVALIDA";

export function direccionDeDestinatarioDesdeTexto(
  texto: string,
): Resultado<string, ErrorDeDestinatario> {
  const correo = emailDeContactoDesdeTexto(texto);
  if (!correo.ok || !FORMA_PERMITIDA.test(correo.valor)) return err("DIRECCION_INVALIDA");
  return ok(correo.valor);
}

/** El largo máximo de la nota del pedido de pago (la repite el CHECK `pedido_nota_ck` de 0196; una sola definición para el dominio, las pantallas y los casos de uso). */
export const LARGO_MAXIMO_DE_LA_NOTA_DEL_PEDIDO = 500;
