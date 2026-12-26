import type { SaldadoParaLaPantalla } from "../tickets-del-dia/texto-del-saldado";
/**
 * El modelo de las pantallas del servicio de la sucursal (SAL-SRV): las rutas, el pedido de cada acción y el cursor de las páginas. Puro: sin React ni servidor. La pantalla no valida el negocio (permiso,
 * sucursal, mesas abiertas): lo decide el servidor dentro de su transacción. Los tipos son lo que entrega `servicios-web.ts` (`ServicioAbiertoParaLaPantalla`, `ListaDeServiciosParaLaPantalla`,
 * `DetalleDelServicioParaLaPantalla`) escrito acá, sin importarlo: la UI no importa la composición (el compilador comprueba que el servidor los entrega).
 */
type Importe = Readonly<{ moneda: string; monto: string }>;

type ServicioParaLaPantalla = Readonly<{
  servicioId: string;
  numero: number;
  fechaNegocio: string;
  estado: "ABIERTO" | "CERRADO";
  abiertoEn: string;
  /** El correo de quien lo abrió; `null` si no se puede mostrar. */
  abiertoPor: string | null;
  cerradoEn: string | null;
  cerradoPor: string | null;
}>;

export type ServicioAbierto = Readonly<{
  servicioId: string;
  numero: number;
  fechaNegocio: string;
  abiertoEn: string;
  abiertoPor: string | null;
}>;

export type ListaDeServiciosParaLaPantalla = Readonly<{
  servicios: readonly ServicioParaLaPantalla[];
  siguiente: Readonly<{ abiertoEn: string; id: string }> | null;
}>;

export type DetalleDelServicioParaLaPantalla = Readonly<{
  servicio: ServicioParaLaPantalla;
  totalCobrado: Importe;
  tickets: readonly Readonly<{
    ticketId: string;
    numero: number;
    estado: string;
    totalVigente: Importe;
    totalCobrado: Importe;
    emitidoEn: string;
    saldado?: SaldadoParaLaPantalla;
    cargadoAHabitacion?: Readonly<{ habitacion: string | null }>;
  }>[];
  siguiente: Readonly<{ emitidoEn: string; id: string }> | null;
}>;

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
/**
 * Qué dibuja la franja del servicio según la lectura: la franja, el error o nada. Con `soloParaAbrir` (la ficha de la mesa, hallazgo H5) la franja sale únicamente si NO hay servicio abierto y si la lectura falla no sale
 * nada (esa pantalla ya tiene su propio error): ante la duda cierra, no ofrece el botón.
 */
export function quePintaLaFranja(
  leido: Readonly<{ ok: true; dato: ServicioAbierto | null }> | Readonly<{ ok: false }>,
  soloParaAbrir: boolean,
): "FRANJA" | "ERROR" | "NADA" {
  if (soloParaAbrir) return leido.ok && leido.dato === null ? "FRANJA" : "NADA";
  return leido.ok ? "FRANJA" : "ERROR";
}

export const armarElPedidoDeAbrir = (claveDeIdempotencia: string) => ({ claveDeIdempotencia });

/** El pedido de «Cerrar servicio»: el servicio que se está viendo. */
export const armarElPedidoDeCerrar = (servicioId: string) => ({ servicioId });
