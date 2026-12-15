import "server-only";

import { atenderReporteDeCsp } from "../../../src/composicion/rutas-de-sistema";

/**
 * El reporte de violaciones de la CSP (`report-to`/`report-uri`, ver `cabeceras.ts`): la puerta de la consola
 * (`proxy.ts`) manda la misma política de contenido que la web, así que sus violaciones llegan acá. Pública: el
 * navegador de cualquier persona que entra a la consola, sin sesión. El detalle de cada violación queda solo en
 * el registro del servidor (nivel warning), nunca en una respuesta.
 */
export function atenderElReporteDeCsp(pedido: Request): Promise<Response> {
  return atenderReporteDeCsp(pedido, {
    registrar: (detalle) => {
      console.warn(detalle);
    },
  });
}
