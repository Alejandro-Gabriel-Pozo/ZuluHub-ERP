import type { DeclaracionDeCaso } from "../../../capacidades/permisos/declaracion";

/**
 * Las consultas de control de «Comprobantes de venta cargados» (CVC-4a-2) y la acción que cada una exige al guard (cruce X1): mirar es de los tres roles (`ventas_cargadas.ver`) dentro de las sucursales de su alcance.
 * Solo informan: no bloquean nada ni escriben.
 */
export const DECLARACIONES_DE_CONSULTAS_DE_VENTA_SIN_EMISION = {
  huecosDeNumeracion: { accion: "ventas_cargadas.ver" },
  facturasSinCobroVinculado: { accion: "ventas_cargadas.ver" },
  diferenciasContraLaCaja: { accion: "ventas_cargadas.ver" },
  vinculosConCobroAnulado: { accion: "ventas_cargadas.ver" },
  cobrosParaVincular: { accion: "ventas_cargadas.ver" },
  listarComprobantesCargados: { accion: "ventas_cargadas.ver" },
  detalleDelComprobanteCargado: { accion: "ventas_cargadas.ver" },
  listarPuntosDeVentaExternos: { accion: "ventas_cargadas.ver" },
  listarConceptosDeVentaCargada: { accion: "ventas_cargadas.ver" },
  emisoresParaElegir: { accion: "ventas_cargadas.administrar_puntos_de_venta" },
  // CVC-7b: los CUIT para leer el archivo que se sube (solo quien importa).
  cuitsParaImportar: { accion: "ventas_cargadas.importar" },
  // CVC-3c-1: lo que alimenta el formulario de carga manual (solo lectura; quien carga).
  datosParaCargarUnComprobante: { accion: "ventas_cargadas.cargar" },
  facturasParaUnaNota: { accion: "ventas_cargadas.cargar" },
  // 0238: el campo «Cliente» y los tickets que la factura puede incluir (solo lectura; quien carga).
  clientesParaCargar: { accion: "ventas_cargadas.cargar" },
  clienteParaCargar: { accion: "ventas_cargadas.cargar" },
  ticketsParaIncluir: { accion: "ventas_cargadas.cargar" },
  topeDelComprobante: { accion: "ventas_cargadas.cargar" },
} as const satisfies Record<string, DeclaracionDeCaso>;
