/**
 * Las direcciones de «Comprobantes de venta cargados» (CVC-3a-2): la página del módulo, desde donde se abre «Administrar», y las dos pantallas de configuración a las que lleva su panel.
 * SUPUESTO (DEC-CVC-034; S-2 de la ficha CVC-3a-2): las rutas las fija quien construye; revertirlas es cambiar estas tres constantes.
 */
export const RUTA_DE_VENTAS_CARGADAS = "/ventas-cargadas";
export const RUTA_DE_PUNTOS_DE_VENTA_EXTERNOS = `${RUTA_DE_VENTAS_CARGADAS}/puntos-de-venta`;
export const RUTA_DE_CONCEPTOS_DE_VENTA_CARGADA = `${RUTA_DE_VENTAS_CARGADAS}/conceptos`;
