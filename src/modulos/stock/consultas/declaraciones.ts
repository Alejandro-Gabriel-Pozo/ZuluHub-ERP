import type { DeclaracionDeCaso } from "../../../capacidades/permisos/declaracion";

/**
 * Las consultas por pantalla de stock (ADR-005; E5 §3.4) y la acción que cada una exige al guard (cruce X1). Mirar es de los tres roles; el
 * operador solo ve lo de sus sucursales (filtro en la consulta). `verificarSaldos` es del gerente (`stock.verificar_saldos`). Cada tramo suma
 * las suyas acá.
 */
export const DECLARACIONES_DE_CONSULTAS = {
  listarDepositos: { accion: "stock.ver" },
  existencias: { accion: "stock.ver" },
  existenciasNegativas: { accion: "stock.ver" },
  libroDeArticulo: { accion: "stock.ver" },
  // La pestaña «Movimientos» (STK-B1): el libro de un depósito, una tarjeta por renglón.
  movimientosDelDeposito: { accion: "stock.ver" },
  // Los selectores de artículo de los formularios de movimiento (STK-B2): los activos que se pueden mover.
  articulosControlados: { accion: "stock.ver" },
  fichaDeMovimiento: { accion: "stock.ver" },
  movimientosPorOrigen: { accion: "stock.ver" },
  verificarSaldos: { accion: "stock.verificar_saldos" },
  // Lo que el sistema creía, lo movido desde la hora del conteo y la diferencia solo viajan con `conteos.aplicar` (a ciegas): lo decide la consulta, no la pantalla.
  fichaDeConteo: { accion: "stock.ver" },
  // El «ver detalle» opcional de la revisión (movimientos posteriores a la hora del conteo): es parte de revisar, que es de `conteos.aplicar`.
  candidatosDeConteo: { accion: "conteos.aplicar" },
  listarConteos: { accion: "stock.ver" },
  // La receta es de la empresa, no de una sucursal: la ve quien puede mirar stock (E5-T7).
  composicionDeProducto: { accion: "stock.ver" },
  // El tilde «Se controla el stock» de la ficha del producto: si tiene un artículo de stock activo.
  controlDeStockDelProducto: { accion: "stock.ver" },
  // E6: la ficha, la comparación, las versiones y la ficha de cocina. Los costos de la ficha y de la comparación viajan solo con `costos.ver`:
  // lo decide la consulta con el rol de la misma transacción, no la pantalla.
  fichaDeReceta: { accion: "stock.ver" },
  compararVersiones: { accion: "stock.ver" },
  versionesDeReceta: { accion: "stock.ver" },
  fichaDeCocina: { accion: "stock.ver" },
  // La pantalla de Recetas (B1 a B4): la lista, una receta con su última versión, los ingredientes que se ofrecen y la vista previa de lo que se arma. Los costos viajan solo con `costos.ver`.
  listarRecetas: { accion: "stock.ver" },
  recetaDeProducto: { accion: "stock.ver" },
  // Receta propia por sucursal (CYN 74): la receta tal como rige en una sucursal, con el aviso «la central cambió» calculado.
  recetaDeSucursal: { accion: "stock.ver" },
  ingredientesParaReceta: { accion: "stock.ver" },
  vistaPreviaDeReceta: { accion: "stock.ver" },
  // E6-T7: lotes, lo que vence y la trazabilidad. Mirar es de los tres roles; el importe de lo vencido viaja solo con `costos.ver`.
  lotesDeArticulo: { accion: "lotes.ver" },
  vencimientosProximos: { accion: "lotes.ver" },
  trazabilidadDeLote: { accion: "lotes.ver" },
  // Costos (E5-T10, P-1): quien no puede ver costos no los ve nunca. Solo gerente y administrador (`costos.ver`).
  existenciaValorizada: { accion: "costos.ver" },
  existenciasValorizadas: { accion: "costos.ver" },
  costoDeRenglon: { accion: "costos.ver" },
  ultimoCostoDeCompra: { accion: "costos.ver" },
  // La pantalla «Diferencias observadas» (PR-STK-OBS, DEC-STK-022): cantidades y valores, todo detrás de `costos.ver` (el faltante ya es dato sensible).
  diferenciaObservadaPorIngrediente: { accion: "costos.ver" },
  // Las excepciones de existencia negativa (DEC-STK-025): el reporte del día y el aviso del cierre de una venta. Sin valorizar: las ve quien puede mirar stock (`stock.ver`).
  excepcionesDeNegativoDelDia: { accion: "stock.ver" },
  excepcionesDeNegativoDeUnaVenta: { accion: "stock.ver" },
  // «Ventas sin descontar» (DEC-STK-030): la lista la mira quien mira stock; descontar o ajustar exige `stock.ajustar` (casos de uso).
  pendientesDeDescontar: { accion: "stock.ver" },
  // Los avisos de «sin artículo ni receta» (DEC-STK-026). QUIÉN los ve está SOLO acá: gerente y administrador por defecto (DEC-STK-027, dueño 17/12/2026: «Encargado lo crea el gerente»; el gerente puede dar la acción a un rol propio), con una acción propia de stock (`stock.ver_cobertura_de_consumo`; un módulo solo exige las acciones del suyo, X1). No llevan cantidades ni existencias: solo el nombre del insumo.
  coberturaDeInsumos: { accion: "stock.ver_cobertura_de_consumo" },
  coberturaDeUnaVenta: { accion: "stock.ver_cobertura_de_consumo" },
} as const satisfies Record<string, DeclaracionDeCaso>;
