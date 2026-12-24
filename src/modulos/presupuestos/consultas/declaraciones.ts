import type { DeclaracionDeCaso } from "../../../capacidades/permisos/declaracion";

/** Las consultas de Presupuestos y la acción que cada una exige al guard. */
export const DECLARACIONES_DE_CONSULTAS = {
  listarPresupuestos: { accion: "presupuestos.ver" },
  verPresupuesto: { accion: "presupuestos.ver" },
  obtenerPdfDePresupuesto: { accion: "presupuestos.ver" },
  verReferenciasDePresupuesto: { accion: "presupuestos.ver" },
  obtenerArchivoDeReferencia: { accion: "presupuestos.ver" },
  verPlantillaDePresupuesto: { accion: "presupuestos.configurar_documento" },
} as const satisfies Record<string, DeclaracionDeCaso>;
