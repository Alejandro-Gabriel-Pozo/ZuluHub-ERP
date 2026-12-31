import "server-only";
import { claveDelNombreDeLaAccion } from "../../../src/capacidades/vocabulario/nombre-de-la-accion";
import type { ClaveDeTexto } from "../../../src/capacidades/vocabulario/catalogo";
import { texto } from "../../../src/capacidades/vocabulario/vocabulario";
import type { ClaveAccion } from "../../../src/capacidades/modulos/catalogo";

/**
 * Para llevar a deshacer algo (DEC-COM-283) hace falta poder ABRIR la pantalla de destino y anular ahí: `null` si la persona tiene todas; si no, el aviso que nombra la primera que de verdad le falta (DEC-PAN-138).
 */
export function avisoDelPermisoQueFalta(
  tiene: readonly string[],
  acciones: readonly ClaveAccion[],
): string | null {
  const falta = acciones.find((a) => !tiene.includes(a));
  return falta === undefined
    ? null
    : texto({}, "error.sin_permiso_con_nombre", {
        permiso: texto({}, claveDelNombreDeLaAccion(falta) as ClaveDeTexto),
      });
}
