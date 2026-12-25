import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

/** El nombre del permiso de los motivos por empresa (`roles.accion.motivos.*`): lo aprobó el dueño el 25/12/2026 (DEC-IDE-014). */
export const TEXTOS_DE_ACCIONES_DE_MOTIVOS = {
  "roles.accion.motivos.administrar": nombreDeAccionDeRol("Administrar los motivos", undefined, {
    decision: "DEC-IDE-014",
  }),
} as const;
