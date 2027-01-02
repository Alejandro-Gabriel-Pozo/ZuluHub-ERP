import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

/** Los nombres de los permisos de Abonos en la pantalla de roles (SUPUESTO (DEC-RES-194), aceptado por el orquestador). */
export const TEXTOS_DE_ACCIONES_DE_ABONOS = {
  "roles.accion.abonos.gestionar": nombreDeAccionDeRol("Cargar y dar de baja abonos", undefined, {
    decision: "DEC-RES-194",
  }),
  "roles.accion.abonos.cobrar": nombreDeAccionDeRol("Cobrar cuotas de abonos", undefined, {
    decision: "DEC-RES-196",
  }),
} as const;
