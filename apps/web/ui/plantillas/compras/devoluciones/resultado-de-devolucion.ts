import type { ErrorPublico } from "../../../../../../src/capacidades/experiencia/respuesta";

/**
 * Lo que devuelve la acción de anular una devolución a su pantalla (Compras N4), con la forma que lee `useActionState`. No redirige (un `redirect` dentro de una acción pierde el host): si salió bien la
 * pantalla recarga con `window.location.assign`. Vive en la interfaz porque lo leen componentes de cliente; el servidor lo importa (una regla, un lugar). Nunca trae un id interno de más.
 */
export type ResultadoDeLaDevolucion =
  | Readonly<{ estado: "INICIAL" }>
  | Readonly<{ estado: "HECHO"; ruta: string }>
  | Readonly<{ estado: "ERROR"; error: ErrorPublico }>;

export const DEVOLUCION_INICIAL: ResultadoDeLaDevolucion = { estado: "INICIAL" };
