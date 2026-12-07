import type { ErrorPublico } from "../../../../../../src/capacidades/experiencia/respuesta";

/**
 * Lo que devuelven las acciones de pedir y de anular una orden a su pantalla (N4), con la forma que lee `useActionState`. Ninguna redirige (un `redirect` dentro de una acción pierde el host): si salió bien la
 * pantalla recarga con `window.location.assign`. Vive en la interfaz porque lo leen componentes de cliente; el servidor lo importa (una regla, un lugar). Solo trae lo que la pantalla necesita.
 */
export type ResultadoDeLaOrden =
  | Readonly<{ estado: "INICIAL" }>
  | Readonly<{ estado: "HECHO"; ruta: string }>
  | Readonly<{ estado: "ERROR"; error: ErrorPublico }>;

export const ORDEN_INICIAL: ResultadoDeLaOrden = { estado: "INICIAL" };
