/**
 * El modelo del aviso «Este huésped ya se alojó antes» de «Cargar reserva» (DEC-RES-045): de lo que el operador tiene escrito, qué hay que consultar al salir de un campo, y nada más. Puro: sin
 * React ni servidor. El aviso es una ayuda a DEMANDA: se consulta al salir del documento, del teléfono o del correo, y solo si lo que hay para consultar cambió desde la última consulta. Nada de
 * sondeo, de refresco ni de una consulta por tecla. Si no hay nada que consultar, el aviso se oculta sin preguntar. Qué señal vale (documento válido, teléfono de al menos 8 dígitos, correo con
 * forma) lo decide el servidor: acá solo se evita preguntar por campos vacíos. Pruebas: `test/web/modelo-del-aviso-de-huesped.test.ts`.
 */

/** Lo que hay escrito en los cuatro campos que sirven para reconocer a un huésped (el nombre no cuenta). */
export type CamposDelHuesped = Readonly<{
  documentoTipo: string;
  documentoNumero: string;
  telefono: string;
  email: string;
}>;

/** Lo que se consulta: los mismos cuatro, sin blancos en los extremos; el documento solo si están el tipo y el número. */
export type PedidoDelAviso = CamposDelHuesped;

export type DecisionDelAviso =
  | Readonly<{ accion: "OCULTAR" }>
  | Readonly<{ accion: "NADA" }>
  | Readonly<{ accion: "CONSULTAR"; pedido: PedidoDelAviso; clave: string }>;

/** El pedido con lo escrito, o `null` si no hay ni documento completo, ni teléfono, ni correo. */
export function pedidoDelAviso(campos: CamposDelHuesped): PedidoDelAviso | null {
  const tipo = campos.documentoTipo.trim();
  const numero = campos.documentoNumero.trim();
  const conDocumento = tipo !== "" && numero !== "";
  const pedido: PedidoDelAviso = {
    documentoTipo: conDocumento ? tipo : "",
    documentoNumero: conDocumento ? numero : "",
    telefono: campos.telefono.trim(),
    email: campos.email.trim(),
  };
  return !conDocumento && pedido.telefono === "" && pedido.email === "" ? null : pedido;
}

/** Dos pedidos iguales tienen la misma clave. */
export const claveDelPedido = (p: PedidoDelAviso): string =>
  JSON.stringify([p.documentoTipo, p.documentoNumero, p.telefono, p.email]);

/** Al salir de un campo: ocultar el aviso (nada que consultar), no hacer nada (lo mismo que la última consulta) o consultar. `ultimaClave` es `""` si no hubo consulta. */
export function decidirElAviso(campos: CamposDelHuesped, ultimaClave: string): DecisionDelAviso {
  const pedido = pedidoDelAviso(campos);
  if (pedido === null) return { accion: "OCULTAR" };
  const clave = claveDelPedido(pedido);
  return clave === ultimaClave ? { accion: "NADA" } : { accion: "CONSULTAR", pedido, clave };
}
