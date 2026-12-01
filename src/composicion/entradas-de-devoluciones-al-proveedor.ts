import { z } from "zod";
import { FORMA_DEL_CURSOR_DE_DEVOLUCIONES } from "../modulos/compras/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import {
  decimal,
  identificador,
  leer,
  texto,
  type ErrorDeEntrada,
} from "./entradas-de-facturacion";

/**
 * La frontera de las pantallas de «Devoluciones al proveedor» (Compras N4): de lo que trae el navegador a lo que reciben el caso de uso y las consultas. Lista de permitidos: solo se toman los campos
 * declarados (un campo de más es un pedido inválido, no se ignora). La empresa, la persona y la sucursal NO se leen del pedido: las pone el servidor. La clave del envío (un UUID que genera la pantalla
 * por intento) es la idempotencia: la misma clave con el mismo contenido devuelve la misma devolución. El motivo es el id de un valor de la lista del sistema (lo comprueba la base al guardar); la cantidad
 * va como TEXTO decimal, nunca `number`; el depósito, el proveedor y los productos son ids que el servidor vuelve a validar con lo guardado.
 * Previene: dinero o cantidades como `number`, una devolución en la sucursal o empresa que diga el navegador, un campo que entra por la puerta de atrás. Chequeo: `entradas-de-devoluciones-al-proveedor.test.ts`.
 */

const MAXIMO_DE_LINEAS = 100;

const formaDeLinea = z.strictObject({ productoId: identificador, cantidad: decimal });

/** El remito de devolución es opcional; si se manda va completo (número y fecha): qué es válido de cada uno lo decide el dominio (`leerDevolucion`). */
const formaDelRemito = z.strictObject({ numero: texto, fecha: z.string().max(40) });

const formaDeDevolver = z.strictObject({
  clave: identificador,
  proveedorId: identificador,
  depositoId: identificador,
  motivoId: identificador,
  /** Solo si la persona confirmó dejar la existencia en negativo (control `stock.existencia_negativa` en AVISAR). */
  confirmoExistenciaNegativa: z.boolean().nullish(),
  remito: formaDelRemito.nullish(),
  lineas: z.array(formaDeLinea).min(1).max(MAXIMO_DE_LINEAS),
});

export type EntradaWebDeDevolver = Readonly<{
  clave: string;
  proveedorId: string;
  depositoId: string;
  motivoId: string;
  confirmoExistenciaNegativa: boolean;
  remito: Readonly<{ numero: string; fecha: string }> | null;
  lineas: readonly Readonly<{ productoId: string; cantidad: string }>[];
}>;

export function entradaDeDevolverAlProveedor(
  crudo: unknown,
): Resultado<EntradaWebDeDevolver, ErrorDeEntrada> {
  const forma = leer(formaDeDevolver, crudo);
  if (!forma.ok) return forma;
  const f = forma.valor;
  return ok({
    clave: f.clave,
    proveedorId: f.proveedorId,
    depositoId: f.depositoId,
    motivoId: f.motivoId,
    confirmoExistenciaNegativa: f.confirmoExistenciaNegativa === true,
    remito:
      f.remito === undefined || f.remito === null
        ? null
        : { numero: f.remito.numero, fecha: f.remito.fecha },
    lineas: f.lineas.map((l) => ({ productoId: l.productoId, cantidad: l.cantidad })),
  });
}

const formaDeAnular = z.strictObject({ devolucionId: identificador, motivo: texto });

export type EntradaWebDeAnularDevolucion = Readonly<{ devolucionId: string; motivo: string }>;

export function entradaDeAnularDevolucion(
  crudo: unknown,
): Resultado<EntradaWebDeAnularDevolucion, ErrorDeEntrada> {
  return leer(formaDeAnular, crudo);
}

const formaDeLaFicha = z.strictObject({ devolucionId: identificador });

/** La ficha de una devolución: solo el id (un UUID). */
export function entradaDeFichaDeDevolucion(
  crudo: unknown,
): Resultado<Readonly<{ devolucionId: string }>, ErrorDeEntrada> {
  return leer(formaDeLaFicha, crudo);
}

export type EntradaWebDeListarDevoluciones = Readonly<{
  /** El cursor opaco de la página anterior; `null` = primera página. */
  despuesDe: string | null;
}>;

/** La lista de devoluciones: de la dirección solo se lee `despues`; un cursor mal formado rechaza el pedido (no se adivina desde dónde seguir). La sucursal la pone el servidor. */
export function entradaDeListarDevoluciones(
  crudo: unknown,
): Resultado<EntradaWebDeListarDevoluciones, ErrorDeEntrada> {
  const valor =
    typeof crudo === "object" && crudo !== null && Object.hasOwn(crudo, "despues")
      ? (crudo as Readonly<Record<string, unknown>>)["despues"]
      : null;
  const cursor = typeof valor === "string" ? valor : null;
  if (cursor !== null && cursor !== "" && !FORMA_DEL_CURSOR_DE_DEVOLUCIONES.test(cursor)) {
    return err({ codigo: "FISCAL_DATOS_INVALIDOS", campo: "despues" });
  }
  return ok({ despuesDe: cursor === "" ? null : cursor });
}
