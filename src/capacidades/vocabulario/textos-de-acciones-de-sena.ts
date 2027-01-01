import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

/** El nombre del permiso de deshacer una seña aplicada a una factura: texto SUPUESTO hasta la hoja del dueño (DEC-CCL-070). */
export const TEXTOS_DE_ACCIONES_DE_SENA = {
  "roles.accion.cuenta_corriente.deshacer_sena_aplicada": nombreDeAccionDeRol(
    "Deshacer una seña aplicada",
    undefined,
    { decision: "DEC-CCL-070" },
  ),
} as const;
