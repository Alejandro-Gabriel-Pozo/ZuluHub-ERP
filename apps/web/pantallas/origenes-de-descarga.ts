import type { ClaveDeTexto } from "../../../src/capacidades/vocabulario/catalogo";
import { esUuidCanonico } from "../../../src/primitivas/identificadores/marca";

/**
 * De qué pantalla sale cada descarga: su título (un texto que esa pantalla ya muestra) y la ruta a la que vuelve «Volver» si la descarga se rechaza. Una descarga de un registro vuelve a SU
 * ficha, con el identificador de la propia dirección solo si es un identificador; si no, a la lista (así nunca se escribe en la página algo que mandó quien pide).
 */
export type OrigenDeLaDescarga = Readonly<{ titulo: ClaveDeTexto; volver: `/${string}` }>;

const fija = (titulo: ClaveDeTexto, volver: `/${string}`): OrigenDeLaDescarga => ({
  titulo,
  volver,
});

const deUnRegistro =
  (titulo: ClaveDeTexto, lista: `/${string}`) =>
  (id: string): OrigenDeLaDescarga =>
    fija(titulo, esUuidCanonico(id) ? `${lista}/${id}` : lista);

export const DESDE_COMPRAS = fija("compras.compra.compras", "/compras");
export const DESDE_EL_LIBRO_IVA = fija("compras.libro_iva.titulo", "/compras/libro-iva");
export const DESDE_EL_GASTO_POR_RUBRO = fija(
  "compras.gasto_por_rubro.titulo",
  "/compras/gasto-por-rubro",
);
export const DESDE_VENTAS_CARGADAS = fija("roles.modulo.venta_sin_emision", "/ventas-cargadas");
export const DESDE_CUENTA_CORRIENTE = fija(
  "cuenta_corriente.lista.titulo",
  "/caja/cuenta-corriente",
);
export const DESDE_EL_CIERRE_DEL_DIA = fija("cierre.titulo", "/caja/cierre-del-dia");
export const DESDE_EL_VALORIZADO = fija("stock.valorizado.pantalla", "/stock/valorizado");
export const DESDE_LOS_MOVIMIENTOS_DE_STOCK = fija(
  "stock.pantalla.movimientos",
  "/stock/movimientos",
);
export const desdeElComprobante = deUnRegistro(
  "fiscal.pantalla.titulo",
  "/facturacion/comprobantes",
);
export const desdeElPedidoDePago = deUnRegistro(
  "roles.accion.pedidos_de_pago.ver",
  "/compras/pedidos-de-pago",
);
export const desdeElPresupuesto = deUnRegistro("presupuestos.menu.titulo", "/presupuestos");

const FORMA_DE_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** «Volver» con el período que se había elegido, para corregirlo sin escribirlo de nuevo: solo dos fechas con forma de fecha; cualquier otra cosa no viaja. */
export function conElPeriodo(
  origen: OrigenDeLaDescarga,
  parametros: URLSearchParams,
): OrigenDeLaDescarga {
  const desde = parametros.get("desde") ?? "";
  const hasta = parametros.get("hasta") ?? "";
  return FORMA_DE_FECHA.test(desde) && FORMA_DE_FECHA.test(hasta)
    ? fija(origen.titulo, `${origen.volver}?desde=${desde}&hasta=${hasta}`)
    : origen;
}
