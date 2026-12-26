import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

/** El nombre del permiso del informe de anulaciones (`roles.accion.informe_de_anulaciones.*`): lo aprobó el dueño el 25/12/2026 (DEC-IDE-015). */
export const TEXTOS_DE_ACCIONES_DE_ANULACIONES = {
  "roles.accion.informe_de_anulaciones.ver": nombreDeAccionDeRol(
    "Ver el informe de anulaciones",
    undefined,
    { decision: "DEC-IDE-015" },
  ),
} as const;
