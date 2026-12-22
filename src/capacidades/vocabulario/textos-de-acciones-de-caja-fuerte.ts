import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";
import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";

/** Los nombres de los tres permisos de la caja fuerte (E1a): DEC-CAJ-128, SUPUESTO pendiente de que el dueño apruebe los permisos y sus palabras. */
const FUENTE: FuenteDeTexto = { decision: "DEC-CAJ-128" };

export const TEXTOS_DE_ACCIONES_DE_CAJA_FUERTE = {
  "roles.accion.caja_fuerte.ver": nombreDeAccionDeRol("Ver la caja fuerte", undefined, FUENTE),
  "roles.accion.caja_fuerte.traspasar": nombreDeAccionDeRol(
    "Traspasar entre la caja y la caja fuerte",
    undefined,
    FUENTE,
  ),
  "roles.accion.caja_fuerte.administrar": nombreDeAccionDeRol(
    "Crear y contar la caja fuerte",
    undefined,
    FUENTE,
  ),
} as const;
