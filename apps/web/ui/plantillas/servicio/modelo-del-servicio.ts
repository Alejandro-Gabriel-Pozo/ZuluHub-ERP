import type {
  DetalleDelServicioParaLaPantalla,
  ListaDeServiciosParaLaPantalla,
  ServicioAbiertoParaLaPantalla,
} from "../../../../../src/composicion/servicios-web";

/**
 * El modelo de las pantallas del servicio de la sucursal (SAL-SRV): las rutas, el pedido de cada acción y el cursor de las páginas. Puro: sin React ni servidor. La pantalla no valida el negocio (permiso,
 * sucursal, mesas abiertas): lo decide el servidor dentro de su transacción.
 */
export type { DetalleDelServicioParaLaPantalla, ListaDeServiciosParaLaPantalla };
export type ServicioAbierto = NonNullable<ServicioAbiertoParaLaPantalla>;

/** La ruta de la lista de servicios (la fila del menú, la ficha y los enlaces la importan de acá). */
export const RUTA_DE_SERVICIOS = "/ventas/servicios";

export const rutaDelServicio = (servicioId: string): string =>
  `${RUTA_DE_SERVICIOS}/${encodeURIComponent(servicioId)}`;

/** El parámetro de la dirección con el que se pide la página que sigue: el último que se vio, separado por una barra vertical (ningún instante ni uuid la lleva). */
const SEPARADOR_DE_CURSOR = "|";

export const rutaDeMasServicios = (cursor: Readonly<{ abiertoEn: string; id: string }>): string =>
  `${RUTA_DE_SERVICIOS}?despues=${encodeURIComponent(`${cursor.abiertoEn}${SEPARADOR_DE_CURSOR}${cursor.id}`)}`;

export const rutaDeMasTickets = (
  servicioId: string,
  cursor: Readonly<{ emitidoEn: string; id: string }>,
): string =>
  `${rutaDelServicio(servicioId)}?despues=${encodeURIComponent(`${cursor.emitidoEn}${SEPARADOR_DE_CURSOR}${cursor.id}`)}`;

/**
 * El cursor que trae la dirección: `undefined` si no hay; con la forma «instante|id» sus dos partes; cualquier otra cosa se vuelve un cursor vacío que el servidor rechaza (nunca se descarta en silencio
 * para mostrar la primera página como si fuera la pedida).
 */
export function cursorDeLaDireccion(
  valor: string | readonly string[] | undefined,
): Readonly<{ instante: string; id: string }> | undefined {
  if (valor === undefined) return undefined;
  const texto = typeof valor === "string" ? valor : (valor[0] ?? "");
  const partes = texto.split(SEPARADOR_DE_CURSOR);
  return partes.length === 2
    ? { instante: partes[0] ?? "", id: partes[1] ?? "" }
    : { instante: "", id: "" };
}

/** El pedido de «Abrir servicio»: solo la clave del intento (es el id del servicio). La sucursal la pone el servidor. */
export const armarElPedidoDeAbrir = (claveDeIdempotencia: string) => ({ claveDeIdempotencia });

/** El pedido de «Cerrar servicio»: el servicio que se está viendo. */
export const armarElPedidoDeCerrar = (servicioId: string) => ({ servicioId });
