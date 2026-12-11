/**
 * Las direcciones de «Comprobantes de venta cargados» (CVC-3a-2): la página del módulo, desde donde se abre «Administrar», y las dos pantallas de configuración a las que lleva su panel.
 * SUPUESTO (DEC-CVC-034; S-2 de la ficha CVC-3a-2): las rutas las fija quien construye; revertirlas es cambiar estas tres constantes.
 */
export const RUTA_DE_VENTAS_CARGADAS = "/ventas-cargadas";
export const RUTA_DE_PUNTOS_DE_VENTA_EXTERNOS = `${RUTA_DE_VENTAS_CARGADAS}/puntos-de-venta`;
export const RUTA_DE_CONCEPTOS_DE_VENTA_CARGADA = `${RUTA_DE_VENTAS_CARGADAS}/conceptos`;
/** El detalle de un comprobante cargado (CVC-3b-2, S-7 de la ficha CVC-3b): `/ventas-cargadas/{id}`; las rutas fijas (`conceptos`, `puntos-de-venta`) ganan. El id es un UUID que sale de la consulta del servidor. */
export const rutaDelComprobanteCargado = (comprobanteId: string): string =>
  `${RUTA_DE_VENTAS_CARGADAS}/${comprobanteId}`;

/** La pantalla «Cargar comprobante» (CVC-3c-2): `/ventas-cargadas/cargar`; las rutas fijas ganan a `/[id]`. */
export const RUTA_DE_CARGAR_COMPROBANTE = `${RUTA_DE_VENTAS_CARGADAS}/cargar`;
/** La pantalla del importador de ARCA (CVC-7c): `/ventas-cargadas/importar`; las rutas fijas ganan a `/[id]`. */
export const RUTA_DE_IMPORTAR_COMPROBANTES = `${RUTA_DE_VENTAS_CARGADAS}/importar`;

/** La pantalla de anular un comprobante cargado (CVC-3d-2): `/ventas-cargadas/{id}/anular`. */
export const rutaDeAnularElComprobante = (comprobanteId: string): string =>
  `${RUTA_DE_VENTAS_CARGADAS}/${comprobanteId}/anular`;
/** La pantalla de corregir una factura cargada (CVC-3d-2b): `/ventas-cargadas/{id}/corregir`. */
export const rutaDeCorregirElComprobante = (comprobanteId: string): string =>
  `${RUTA_DE_VENTAS_CARGADAS}/${comprobanteId}/corregir`;
