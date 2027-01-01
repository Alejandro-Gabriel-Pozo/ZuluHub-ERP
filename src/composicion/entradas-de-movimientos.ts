import { z } from "zod";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import {
  decimal,
  identificador,
  leer,
  texto,
  type ErrorDeEntrada,
} from "./entradas-de-facturacion-lectura";

/**
 * La frontera de los movimientos de stock a mano (Entrada, Salida, Transferir, Ajustar, Anular): de lo que manda el navegador a lo que recibe la composición. Solo la FORMA: la cantidad, el costo, el motivo
 * y el detalle los valida el servidor. La empresa, la persona y la sucursal no se leen del pedido; el artículo viaja como id (su producto y su unidad los resuelve el servidor, nunca el navegador).
 * Un costo o un detalle en blanco es «ausente».
 */

export const enBlanco = (v: string | undefined): string | undefined =>
  v === undefined || v.trim() === "" ? undefined : v;

const formaDeMovimiento = z.object({
  clave: identificador,
  depositoId: identificador,
  articuloId: identificador,
  cantidad: decimal,
  motivo: texto,
  costoUnitario: decimal.optional(),
  detalle: texto.optional(),
  /** Solo en una ENTRADA de un artículo controlado por lote (STK-E2b): el código del lote y su vencimiento; el servidor valida la forma y las reglas. En blanco = ausente. */
  loteCodigo: texto.optional(),
  loteVence: texto.optional(),
  /** El día (AAAA-MM-DD) de la entrada o la salida; en blanco = hoy. El servidor valida la forma y la regla. */
  fecha: texto.optional(),
  /** La persona vio el aviso de fecha pasada o de entrada parecida y lo confirmó (cada uno por separado). */
  confirmarFecha: z.enum(["", "1"]).optional(),
  confirmarParecida: z.enum(["", "1"]).optional(),
  confirmar: z.enum(["", "1"]).optional(),
  /** La persona vio «Este lote venció el…» y tocó «Cargar igual» (DEC-STK-039). Campo aparte: confirmar otra cosa no confirma esto. */
  confirmarVencido: z.enum(["", "1"]).optional(),
});
export type EntradaWebDeMovimiento = Readonly<{
  clave: string;
  depositoId: string;
  articuloId: string;
  cantidad: string;
  motivo: string;
  costoUnitario: string | undefined;
  detalle: string | undefined;
  loteCodigo: string | undefined;
  loteVence: string | undefined;
  fecha: string | undefined;
  confirmarFecha?: boolean;
  confirmarParecida?: boolean;
  /** La persona vio el aviso «va a quedar en negativo» y lo confirmó (solo sirve con el nivel AVISAR). */
  confirmar: boolean;
  confirmarVencido?: boolean;
}>;
export function entradaDeMovimiento(
  crudo: unknown,
): Resultado<EntradaWebDeMovimiento, ErrorDeEntrada> {
  const f = leer(formaDeMovimiento, crudo);
  if (!f.ok) return f;
  const { confirmarVencido, confirmarFecha, confirmarParecida, ...valor } = f.valor;
  return f.ok
    ? ok({
        ...valor,
        ...(confirmarVencido === "1" ? { confirmarVencido: true } : {}),
        costoUnitario: enBlanco(f.valor.costoUnitario),
        detalle: enBlanco(f.valor.detalle),
        loteCodigo: enBlanco(f.valor.loteCodigo),
        loteVence: enBlanco(f.valor.loteVence),
        fecha: enBlanco(f.valor.fecha),
        ...(confirmarFecha === "1" ? { confirmarFecha: true } : {}),
        ...(confirmarParecida === "1" ? { confirmarParecida: true } : {}),
        confirmar: f.valor.confirmar === "1",
      })
    : f;
}

const formaDeTransferencia = z.object({
  clave: identificador,
  origenId: identificador,
  destinoId: identificador,
  articuloId: identificador,
  cantidad: decimal,
  confirmar: z.enum(["", "1"]).optional(),
});
export type EntradaWebDeTransferencia = Readonly<{
  clave: string;
  origenId: string;
  destinoId: string;
  articuloId: string;
  cantidad: string;
  confirmar: boolean;
}>;
export function entradaDeTransferencia(
  crudo: unknown,
): Resultado<EntradaWebDeTransferencia, ErrorDeEntrada> {
  const f = leer(formaDeTransferencia, crudo);
  return f.ok ? ok({ ...f.valor, confirmar: f.valor.confirmar === "1" }) : f;
}

const formaDeAjuste = z.object({
  clave: identificador,
  depositoId: identificador,
  articuloId: identificador,
  sentido: z.enum(["SUMA", "RESTA"]),
  cantidad: decimal,
  detalle: texto.optional(),
});
export type EntradaWebDeAjuste = Readonly<{
  clave: string;
  depositoId: string;
  articuloId: string;
  sentido: "SUMA" | "RESTA";
  cantidad: string;
  detalle: string | undefined;
}>;
export function entradaDeAjuste(crudo: unknown): Resultado<EntradaWebDeAjuste, ErrorDeEntrada> {
  const f = leer(formaDeAjuste, crudo);
  return f.ok ? ok({ ...f.valor, detalle: enBlanco(f.valor.detalle) }) : f;
}

const formaDeAnulacion = z.object({
  clave: identificador,
  movimientoId: identificador,
  detalle: texto.optional(),
});
export type EntradaWebDeAnulacion = Readonly<{
  clave: string;
  movimientoId: string;
  detalle: string | undefined;
}>;
export function entradaDeAnulacion(
  crudo: unknown,
): Resultado<EntradaWebDeAnulacion, ErrorDeEntrada> {
  const f = leer(formaDeAnulacion, crudo);
  return f.ok ? ok({ ...f.valor, detalle: enBlanco(f.valor.detalle) }) : f;
}
