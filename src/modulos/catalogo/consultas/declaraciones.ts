import type { DeclaracionDeCaso } from "../../../capacidades/permisos/declaracion";

/**
 * Las consultas por pantalla del catálogo (ADR-005; E2 mínimo §3.6) y la acción que cada una exige al guard (cruce X1). Mirar es de los
 * tres roles. `cotizarParaVender` NO es una consulta de pantalla: es el puerto que usa quien vende, que autoriza con su propia transición.
 */
export const DECLARACIONES_DE_CONSULTAS = {
  listarProductos: { accion: "productos.ver" },
  hayProductos: { accion: "productos.ver" },
  hayProductosSinPrecio: { accion: "productos.ver" },
  productosParaVender: { accion: "productos.ver" },
  promocionesParaVender: { accion: "productos.ver" },
  verProducto: { accion: "productos.ver" },
  verPresentacionesDelProducto: { accion: "productos.ver" },
  preciosDelProducto: { accion: "productos.ver" },
  productosParaConsumo: { accion: "productos.ver" },
  productosVendibles: { accion: "productos.ver" },
  productosParaCopiar: { accion: "productos.ver" },
  vistaPreviaDeCopiaDeOpciones: { accion: "productos.ver" },
  listarSeccionesDeCarta: { accion: "productos.ver" },
  listarSeccionesParaGestionar: { accion: "productos.ver" },
  listarFichasDeOpcion: { accion: "productos.ver" },
  fichasDeLasOpcionesDelProducto: { accion: "productos.ver" },
  opcionesParaLaPantalla: { accion: "productos.ver" },
  listarFamilias: { accion: "productos.ver" },
  verFamilia: { accion: "productos.ver" },
  listarPromociones: { accion: "productos.ver" },
  verPromocion: { accion: "productos.ver" },
  saleEnLaCartaDeLasPromociones: { accion: "productos.ver" },
  listarUnidades: { accion: "productos.ver" },
  listarClasificacion: { accion: "productos.ver" },
  destinosParaMoverNodo: { accion: "productos.ver" },
  verClasificacionDelProducto: { accion: "productos.ver" },
  verCartaPublica: { accion: "vidrieras.ver" },
  productosOcultos: { accion: "vidrieras.ver" },
  productosFueraDeLaCarta: { accion: "vidrieras.ver" },
  verPlatosDeLaCarta: { accion: "productos.ver" },
  listarCuentasDeImagen: { accion: "vidrieras.administrar_cuentas_de_imagen" },
} as const satisfies Record<string, DeclaracionDeCaso>;
