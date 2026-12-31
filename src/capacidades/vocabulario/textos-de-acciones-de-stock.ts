import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

/**
 * Los nombres de los permisos de stock que ve el gerente en las casillas de «Roles» (`roles.accion.stock.*`), aparte de `textos-de-acciones-de-roles.ts` para que ese archivo no pase el tope de líneas. Los dos
 * primeros ya estaban allí con su fuente (DEC-IDE-002, el dueño aprobó la tabla completa el 26/11/2026) y no cambian; el tercero es de DEC-STK-027 (dueño, 17/12/2026: «Encargado lo crea el gerente»;
 * el gerente puede dar la acción a un rol propio).
 */
const FUENTE = { decision: "DEC-IDE-002" } as const;
const FUENTE_DE_LA_COBERTURA = { decision: "DEC-STK-027" } as const;
const FUENTE_DE_LA_EXPORTACION = { decision: "DEC-STK-047" } as const;

export const TEXTOS_DE_ACCIONES_DE_STOCK = {
  "roles.accion.stock.ver": nombreDeAccionDeRol("Ver el stock", undefined, FUENTE),
  "roles.accion.stock.verificar_saldos": nombreDeAccionDeRol(
    "Verificar los saldos de stock",
    undefined,
    FUENTE,
  ),
  "roles.accion.stock.ver_cobertura_de_consumo": nombreDeAccionDeRol(
    "Ver los avisos de insumos sin artículo ni receta",
    undefined,
    FUENTE_DE_LA_COBERTURA,
  ),
  "roles.accion.stock.exportar": nombreDeAccionDeRol(
    "Exportar el stock a Excel",
    undefined,
    FUENTE_DE_LA_EXPORTACION,
  ),
} as const;
