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

/** La descarga del subdiario (CVC-5): `/ventas-cargadas/exportar`, una ruta de descarga y no una página; las rutas fijas ganan a `/[id]`. */
const RUTA_DE_EXPORTAR_COMPROBANTES = `${RUTA_DE_VENTAS_CARGADAS}/exportar`;
/** La dirección de la descarga del período y la sucursal que la lista tiene aplicados (`AAAA-MM-DD`; el servidor vuelve a validar todo). `null` si falta alguna fecha: el período es obligatorio y no se supone. */
export function direccionDeExportar(
  filtros: Readonly<{ desde: string; hasta: string }>,
  sucursalId: string,
): string | null {
  if (filtros.desde === "" || filtros.hasta === "") return null;
  const parametros = new URLSearchParams({
    desde: filtros.desde,
    hasta: filtros.hasta,
    sucursal: sucursalId,
  });
  return `${RUTA_DE_EXPORTAR_COMPROBANTES}?${parametros.toString()}`;
}
