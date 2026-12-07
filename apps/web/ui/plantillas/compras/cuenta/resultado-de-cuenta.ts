import type { ErrorPublico } from "../../../../../../src/capacidades/experiencia/respuesta";

/**
 * Lo que devuelven las acciones de la cuenta del proveedor (Compras CP-2c-1: pagar a cuenta, registrar anticipo, anular un pago o una retención) a su pantalla, con la forma que lee `useActionState`. Ninguna acción redirige (un `redirect`
 * dentro de una acción pierde el host): si salió bien la pantalla vuelve a abrir la ficha (`ruta`), que ya muestra lo hecho. «Ya estaba» (el mismo pedido repetido: doble clic, reintento) también es `HECHO`: no es un error y se ve igual que la primera vez. Vive en la
 * interfaz porque lo leen componentes de cliente; el servidor lo importa de acá (una regla, un lugar).
 */
export type ResultadoDeCuenta =
  | Readonly<{ estado: "INICIAL" }>
  | Readonly<{ estado: "HECHO"; ruta: string }>
  | Readonly<{ estado: "ERROR"; error: ErrorPublico }>;

export const CUENTA_INICIAL: ResultadoDeCuenta = { estado: "INICIAL" };
