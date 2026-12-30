import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

const FUENTE = { decision: "DEC-CCL-023" } as const;

/** El nombre del permiso de compensar las dos cuentas de una parte (C; dueño, 18/12/2026, «Si»): DEC-CCL-023; el texto lo acepta Padre (delegación fila 173). */
export const TEXTOS_DE_ACCIONES_DE_COMPENSACION = {
  "roles.accion.cuenta_corriente.compensar": nombreDeAccionDeRol(
    "Compensar las cuentas de una parte",
    undefined,
    FUENTE,
  ),
  // 0277 (dueño, 29/12/2026, A-115): el permiso de cargar y anular lo que un cliente ya debía; las palabras las puso el orquestador (DEC-CCL-054).
  "roles.accion.cuenta_corriente.cargar_saldo_inicial": nombreDeAccionDeRol(
    "Cargar el saldo inicial de un cliente",
    undefined,
    { decision: "DEC-CCL-054" },
  ),
} as const;
