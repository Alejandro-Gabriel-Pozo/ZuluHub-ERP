import { z } from "zod";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { identificador, leer, texto } from "./entradas-de-facturacion-lectura";
import { FECHA } from "./entradas-de-reservas";

/**
 * La entrada de «Editar», «Quitar», «Copiar» y la cortesía de una noche en la ficha de la reserva. Lista de permitidos: la estadía, la clave del envío, la noche y los conceptos que se vieron los liga la
 * página con `.bind`; del formulario solo salen los importes (texto decimal) y el motivo. Qué es un importe o un motivo válido lo decide el caso de uso.
 */
type Pedido<T> = Resultado<T, "PEDIDO_INVALIDO">;

const DE_UNA_ESTADIA = { estadiaId: identificador, id: identificador };

const FORMA_DE_AJUSTAR = z.object({
  ...DE_UNA_ESTADIA,
  cambios: z.array(z.object({ renglonId: identificador, importe: texto })).max(1000),
  motivo: texto,
});
const FORMA_DE_QUITAR = z.object({
  ...DE_UNA_ESTADIA,
  renglonIds: z.array(identificador).min(1).max(1000),
  motivo: texto,
});
const FORMA_DE_CORTESIA = z.object({
  ...DE_UNA_ESTADIA,
  noche: FECHA,
  renglonIds: z.array(identificador).max(1000),
  motivo: texto,
});
// «Poner precio»: con una tarifa (y lo que se vio noche por noche) o un total escrito a mano; nunca las dos cosas.
const FORMA_DE_PONER = z.union([
  z.strictObject({
    ...DE_UNA_ESTADIA,
    tarifaId: identificador,
    // Solo después de la salida (DEC-RES-124).
    motivo: texto.optional(),
    visto: z
      .array(z.strictObject({ noche: FECHA, total: texto }))
      .min(1)
      .max(1000),
  }),
  z.strictObject({
    ...DE_UNA_ESTADIA,
    total: texto,
    motivo: texto.optional(),
    // El reparto que se vio antes de guardar.
    visto: z
      .array(z.strictObject({ noche: FECHA, total: texto }))
      .min(1)
      .max(1000),
  }),
]);
const FORMA_DE_REPARTO = z.strictObject({ estadiaId: identificador, total: texto });
const FORMA_DE_COPIAR = z.object({ ...DE_UNA_ESTADIA, noche: FECHA });

export type PedidoDeAjustarElPrecio = z.infer<typeof FORMA_DE_AJUSTAR>;
export type PedidoDeQuitarElPrecio = z.infer<typeof FORMA_DE_QUITAR>;
export type PedidoDeDarLaCortesia = z.infer<typeof FORMA_DE_CORTESIA>;
export type PedidoDePonerElPrecio = z.infer<typeof FORMA_DE_PONER>;
export type PedidoDeVerElReparto = z.infer<typeof FORMA_DE_REPARTO>;
export type PedidoDeCopiarElPrecio = z.infer<typeof FORMA_DE_COPIAR>;

const con =
  <T>(forma: z.ZodType<T>) =>
  (crudo: unknown): Pedido<T> => {
    const leido = leer(forma, crudo);
    return leido.ok ? ok(leido.valor) : err("PEDIDO_INVALIDO");
  };

export const leerElPedidoDeAjustarElPrecio = con(FORMA_DE_AJUSTAR);
export const leerElPedidoDeQuitarElPrecio = con(FORMA_DE_QUITAR);
export const leerElPedidoDePonerElPrecio = con(FORMA_DE_PONER);
export const leerElPedidoDeVerElReparto = con(FORMA_DE_REPARTO);
export const leerElPedidoDeCopiarElPrecio = con(FORMA_DE_COPIAR);
export const leerElPedidoDeDarLaCortesia = con(FORMA_DE_CORTESIA);
