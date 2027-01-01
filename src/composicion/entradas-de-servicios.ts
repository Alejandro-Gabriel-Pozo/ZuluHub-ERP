import { z } from "zod";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import { identificador, leer, type ErrorDeEntrada } from "./entradas-de-facturacion-lectura";

/**
 * La frontera de las acciones y lecturas de los SERVICIOS de la sucursal (SAL-SRV): de lo que manda el navegador a lo que reciben los casos de uso y las consultas de ventas. Solo se toma lo que
 * el esquema declara: la empresa, la persona y la SUCURSAL no se leen del pedido (las pone el servidor con la sucursal elegida en el dispositivo). Esta capa dice si el dato tiene la FORMA
 * pedida; si el servicio existe, es de la sucursal de quien pide y está abierto lo decide el servidor dentro de su transacción. Previene: que una acción confíe en una sucursal del cliente.
 */

/** El cursor de la lista de servicios: el último que se vio (el instante lo valida la consulta). */
/** Un instante ISO UTC como lo escribe `toISOString()`: «2026-11-30T20:00:00.000Z» (24 caracteres). La consulta valida la forma; acá solo se acota el largo. */
const instante = z.string().max(24);
const formaDeCursorDeServicios = z.object({ abiertoEn: instante, id: identificador });
const formaDeCursorDeTickets = z.object({ emitidoEn: instante, id: identificador });

/** Abrir lleva la CLAVE que la pantalla generó para el intento: es el id del servicio, así un doble clic o un reintento no abre otro. */
const formaDeAbrir = z.object({ claveDeIdempotencia: identificador });
const formaDeCerrar = z.object({ servicioId: identificador });
const formaDeLista = z.object({ despuesDe: formaDeCursorDeServicios.optional() });
const formaDelDetalle = z.object({
  servicioId: identificador,
  despuesDe: formaDeCursorDeTickets.optional(),
});

export type EntradaWebDeAbrirServicio = z.output<typeof formaDeAbrir>;

export const entradaDeAbrirServicio = (
  crudo: unknown,
): Resultado<EntradaWebDeAbrirServicio, ErrorDeEntrada> => leer(formaDeAbrir, crudo);
export const entradaDeCerrarServicio = (
  crudo: unknown,
): Resultado<z.output<typeof formaDeCerrar>, ErrorDeEntrada> => leer(formaDeCerrar, crudo);
export const entradaDeListaDeServicios = (
  crudo: unknown,
): Resultado<z.output<typeof formaDeLista>, ErrorDeEntrada> => leer(formaDeLista, crudo);
export const entradaDelDetalleDelServicio = (
  crudo: unknown,
): Resultado<z.output<typeof formaDelDetalle>, ErrorDeEntrada> => leer(formaDelDetalle, crudo);
export const sinEntrada = (): Resultado<Record<string, never>, ErrorDeEntrada> => ok({});
