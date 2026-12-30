import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

/** El nombre del permiso de las cortesías de ventas (`roles.accion.cortesias.*` y el del informe). SUPUESTO (DEC-VEN-192): el texto lo aprueba el dueño (va en su hoja). */
export const TEXTOS_DE_ACCIONES_DE_CORTESIAS = {
  "roles.accion.cortesias.dar": nombreDeAccionDeRol("Dar cortesías", undefined, {
    decision: "DEC-VEN-192",
  }),
  "roles.accion.informe_de_cortesias.ver": nombreDeAccionDeRol(
    "Ver el informe de cortesías",
    undefined,
    { decision: "DEC-VEN-192" },
  ),
} as const;
