import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

/**
 * El nombre del permiso de los motivos por empresa (`roles.accion.motivos.*`). SUPUESTO (DEC-IDE-014): la etiqueta la propuso el
 * ingeniero y falta que la acepte el orquestador (fila 173).
 */
export const TEXTOS_DE_ACCIONES_DE_MOTIVOS = {
  "roles.accion.motivos.administrar": nombreDeAccionDeRol("Administrar los motivos", undefined, {
    decision: "DEC-IDE-014",
  }),
} as const;
