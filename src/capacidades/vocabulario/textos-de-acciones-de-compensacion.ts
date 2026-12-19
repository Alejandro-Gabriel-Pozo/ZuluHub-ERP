import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

const FUENTE = { decision: "DEC-CCL-023" } as const;

/** El nombre del permiso de compensar las dos cuentas de una parte (C; dueño, 18/12/2026, «Si»): DEC-CCL-023; el texto lo acepta Padre (delegación fila 173). */
export const TEXTOS_DE_ACCIONES_DE_COMPENSACION = {
  "roles.accion.cuenta_corriente.compensar": nombreDeAccionDeRol(
    "Compensar las cuentas de una parte",
    undefined,
    FUENTE,
  ),
} as const;
