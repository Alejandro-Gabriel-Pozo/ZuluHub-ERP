import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";
import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";

/** Los nombres de permisos de caja que van aparte porque `textos-de-acciones-de-roles.ts` está en su tope de líneas: los tres de la caja fuerte (E1a; DEC-CAJ-128, el dueño confirmó los permisos el 22/12/2026) y el de bajar la caja del día (DEC-CAJ-188). */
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
  "roles.accion.cajas.exportar": nombreDeAccionDeRol(
    "Exportar la caja del día a Excel",
    undefined,
    { decision: "DEC-CAJ-188" },
  ),
} as const;
