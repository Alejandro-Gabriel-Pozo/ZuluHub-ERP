import { z } from "zod";
import { FORMA_DEL_CURSOR_DE_ORDENES } from "../modulos/compras/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import {
  decimal,
  identificador,
  leer,
  texto,
  type ErrorDeEntrada,
} from "./entradas-de-facturacion-lectura";

/**
 * La frontera de las pantallas de «Órdenes de compra» (N4): de lo que trae el navegador a lo que reciben los casos de uso y las consultas. Lista de permitidos en todas: solo se toman los campos declarados
 * (un campo de más es un pedido inválido, el genérico) y la empresa y la persona NO se leen del pedido (las pone el servidor). Cantidades y precios viajan como TEXTO decimal, nunca `number`; la entrega es una fecha
 * civil `AAAA-MM-DD`. Esta capa solo dice si el dato tiene la FORMA pedida: que el proveedor, la sucursal y los productos existan y sirvan, que la cantidad sea mayor que cero y que la entrega no sea anterior al día
 * del pedido lo decide el servidor dentro de su transacción.
 *  - Crear lleva la clave del envío (un UUID que genera la pantalla por intento): es la idempotencia, la misma clave con el mismo contenido devuelve la misma orden.
 *  - Pedir y anular llevan el id de la orden; anular, además, el motivo escrito. «Pedir» no lleva clave: pedir dos veces es una sola orden con un solo número (lo impone el caso de uso).
 *  - El cursor de la lista sigue la forma que exporta compras (una regla): uno mal formado rechaza el pedido, no se adivina desde dónde seguir.
 * Previene: dinero o cantidades como `number`, una orden con campos que el navegador inventó, una orden en la empresa que diga el navegador y una lista que arranca de un cursor inventado. Chequeo: `entradas-de-ordenes.test.ts`.
 */

/** Un campo opcional en blanco (o ausente) es «no hay»: la entrega y el precio vacíos son «sin entrega» y «Sin precio», nunca cero ni una fecha inventada. */
const enBlancoEsNada = (valor: string | null | undefined): string | null =>
  valor === undefined || valor === null || valor.trim() === "" ? null : valor;

const formaDeLinea = z.strictObject({
  productoId: identificador,
  cantidad: decimal,
  precio: decimal.nullish(),
});

const formaDeCrear = z.strictObject({
  clave: identificador,
  proveedorId: identificador,
  sucursalId: identificador.nullish(),
  entrega: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/)
    .nullish(),
  lineas: z.array(formaDeLinea).min(1),
});

export type EntradaWebDeCrearOrden = Readonly<{
  clave: string;
  proveedorId: string;
  sucursalId: string | null;
  entrega: string | null;
  lineas: readonly Readonly<{ productoId: string; cantidad: string; precio: string | null }>[];
}>;

export function entradaDeCrearOrden(
  crudo: unknown,
): Resultado<EntradaWebDeCrearOrden, ErrorDeEntrada> {
  const forma = leer(formaDeCrear, crudo);
  if (!forma.ok) return forma;
  return ok({
    clave: forma.valor.clave,
    proveedorId: forma.valor.proveedorId,
    sucursalId: forma.valor.sucursalId ?? null,
    entrega: enBlancoEsNada(forma.valor.entrega),
    lineas: forma.valor.lineas.map((l) => ({
      productoId: l.productoId,
      cantidad: l.cantidad,
      precio: enBlancoEsNada(l.precio),
    })),
  });
}

const formaDeLaOrden = z.strictObject({ ordenId: identificador });

/** Pedir y mirar una orden: solo el id (un UUID). */
export function entradaDeOrden(
  crudo: unknown,
): Resultado<Readonly<{ ordenId: string }>, ErrorDeEntrada> {
  return leer(formaDeLaOrden, crudo);
}

const formaDeAnular = z.strictObject({ ordenId: identificador, motivo: texto });

export type EntradaWebDeAnularOrden = Readonly<{ ordenId: string; motivo: string }>;

export function entradaDeAnularOrden(
  crudo: unknown,
): Resultado<EntradaWebDeAnularOrden, ErrorDeEntrada> {
  return leer(formaDeAnular, crudo);
}

export type EntradaWebDeListarOrdenes = Readonly<{
  /** El cursor opaco de la página anterior; `null` = primera página. */
  despuesDe: string | null;
}>;

/** La lista de órdenes: de la dirección solo se lee `despues`; un cursor mal formado rechaza el pedido. Sin filtros en la primera versión. */
export function entradaDeListarOrdenes(
  crudo: unknown,
): Resultado<EntradaWebDeListarOrdenes, ErrorDeEntrada> {
  const valor =
    typeof crudo === "object" && crudo !== null && Object.hasOwn(crudo, "despues")
      ? (crudo as Readonly<Record<string, unknown>>)["despues"]
      : null;
  const cursor = typeof valor === "string" ? valor : null;
  if (cursor !== null && cursor !== "" && !FORMA_DEL_CURSOR_DE_ORDENES.test(cursor)) {
    return err({ codigo: "FISCAL_DATOS_INVALIDOS", campo: "despues" });
  }
  return ok({ despuesDe: cursor === "" ? null : cursor });
}
