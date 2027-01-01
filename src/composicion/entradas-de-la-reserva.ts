import { z } from "zod";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { entero, identificador, leer, texto } from "./entradas-de-facturacion-lectura";
import { DIGITOS, FECHA } from "./entradas-de-reservas";

/**
 * La entrada de las acciones de la pantalla «Reserva» (Reservas; maqueta v1, DEC-RES-046): de lo que manda la página a lo que aceptan `registrarEntrada`, `registrarSalida`, `marcarNoShow` y
 * `cancelarEstadia`. Pura: sin base ni servidor.
 *
 * Lista de permitidos: solo se leen las claves que declara el esquema (la empresa, la persona y la sucursal no se pueden mandar: las fija el servidor). Esta capa dice si el dato tiene la FORMA
 * pedida (un id, un texto de largo acotado); si el motivo es válido (obligatorio, de 1 a 200 caracteres, con una letra) lo decide el caso de uso dentro de la transacción.
 * Modificar una habitación (DEC-RES-049): editar los datos del huésped, reprogramar, cambiar el producto y vincular un cliente. Cada pedido lleva la estadía y, salvo vincular, la versión que se vio al
 * abrir la ficha (las liga la página con `.bind`); el importe pactado, la nota y la habitación NO se pueden mandar (el servidor conserva los que tiene la estadía).
 * Chequeo: `entradas-de-la-reserva.test.ts`.
 */

type Pedido<T> = Resultado<T, "PEDIDO_INVALIDO">;

const FORMA_DE_UNA_ESTADIA = z.object({ estadiaId: identificador });
const FORMA_DE_SALIDA = z.object({ estadiaId: identificador, saldoVisto: texto.optional() });
const FORMA_DE_VINCULAR = z.object({ reservaId: identificador, parteId: identificador });
const FORMA_DE_CANCELAR = z.object({ estadiaId: identificador, motivo: texto });

const FORMA_DE_EDITAR = z.object({
  estadiaId: identificador,
  versionEsperada: entero,
  titular: texto,
  telefono: texto.optional(),
  email: texto.optional(),
  documentoTipo: texto.optional(),
  documentoNumero: texto.optional(),
  adultos: DIGITOS,
  menores: DIGITOS,
});
const FORMA_DE_REPROGRAMAR = z.object({
  estadiaId: identificador,
  versionEsperada: entero,
  entrada: FECHA.optional(),
  salida: FECHA,
});
const FORMA_DE_CAMBIAR_PRODUCTO = z.object({
  estadiaId: identificador,
  versionEsperada: entero,
  armadoId: identificador,
  camaId: identificador.optional(),
});
const FORMA_DE_VINCULAR_LA_ESTADIA = z.object({ estadiaId: identificador, parteId: identificador });

export type PedidoDeEditarLaEstadia = Readonly<{
  estadiaId: string;
  versionEsperada: number;
  titular: string;
  telefono: string | undefined;
  email: string | undefined;
  documentoTipo: string | undefined;
  documentoNumero: string | undefined;
  adultos: number;
  menores: number;
}>;
export type PedidoDeReprogramarLaEstadia = Readonly<{
  estadiaId: string;
  versionEsperada: number;
  /** Sin entrada, la que ya tiene (con el huésped en la casa no se mueve y la pantalla no la manda). */
  entrada: string | undefined;
  salida: string;
}>;
export type PedidoDeCambiarElProducto = Readonly<{
  estadiaId: string;
  versionEsperada: number;
  armadoId: string;
  camaId: string | undefined;
}>;
export type PedidoDeVincularLaEstadia = Readonly<{ estadiaId: string; parteId: string }>;

export function leerElPedidoDeEditarLaEstadia(crudo: unknown): Pedido<PedidoDeEditarLaEstadia> {
  const forma = leer(FORMA_DE_EDITAR, crudo);
  if (!forma.ok) return err("PEDIDO_INVALIDO");
  const v = forma.valor;
  return ok({
    estadiaId: v.estadiaId,
    versionEsperada: v.versionEsperada,
    titular: v.titular,
    telefono: v.telefono,
    email: v.email,
    documentoTipo: v.documentoTipo,
    documentoNumero: v.documentoNumero,
    adultos: Number(v.adultos),
    menores: Number(v.menores),
  });
}

export function leerElPedidoDeReprogramarLaEstadia(
  crudo: unknown,
): Pedido<PedidoDeReprogramarLaEstadia> {
  const forma = leer(FORMA_DE_REPROGRAMAR, crudo);
  if (!forma.ok) return err("PEDIDO_INVALIDO");
  const v = forma.valor;
  return ok({
    estadiaId: v.estadiaId,
    versionEsperada: v.versionEsperada,
    entrada: v.entrada,
    salida: v.salida,
  });
}

export function leerElPedidoDeCambiarElProducto(crudo: unknown): Pedido<PedidoDeCambiarElProducto> {
  const forma = leer(FORMA_DE_CAMBIAR_PRODUCTO, crudo);
  if (!forma.ok) return err("PEDIDO_INVALIDO");
  const v = forma.valor;
  return ok({
    estadiaId: v.estadiaId,
    versionEsperada: v.versionEsperada,
    armadoId: v.armadoId,
    camaId: v.camaId,
  });
}

export function leerElPedidoDeVincularLaEstadia(crudo: unknown): Pedido<PedidoDeVincularLaEstadia> {
  const forma = leer(FORMA_DE_VINCULAR_LA_ESTADIA, crudo);
  return forma.ok
    ? ok({ estadiaId: forma.valor.estadiaId, parteId: forma.valor.parteId })
    : err("PEDIDO_INVALIDO");
}

export type PedidoDeUnaEstadia = Readonly<{ estadiaId: string }>;
export type PedidoDeCancelarUnaEstadia = Readonly<{ estadiaId: string; motivo: string }>;

export type PedidoDeVincularLaReserva = Readonly<{ reservaId: string; parteId: string }>;

export function leerElPedidoDeVincularLaReserva(crudo: unknown): Pedido<PedidoDeVincularLaReserva> {
  const forma = leer(FORMA_DE_VINCULAR, crudo);
  return forma.ok
    ? ok({ reservaId: forma.valor.reservaId, parteId: forma.valor.parteId })
    : err("PEDIDO_INVALIDO");
}

export function leerElPedidoDeUnaEstadia(crudo: unknown): Pedido<PedidoDeUnaEstadia> {
  const forma = leer(FORMA_DE_UNA_ESTADIA, crudo);
  return forma.ok ? ok({ estadiaId: forma.valor.estadiaId }) : err("PEDIDO_INVALIDO");
}

export function leerElPedidoDeRegistrarSalida(
  crudo: unknown,
): Pedido<Readonly<{ estadiaId: string; saldoVisto: string | undefined }>> {
  const r = leer(FORMA_DE_SALIDA, crudo);
  return r.ok
    ? ok({ estadiaId: r.valor.estadiaId, saldoVisto: r.valor.saldoVisto })
    : err("PEDIDO_INVALIDO");
}

export function leerElPedidoDeCancelarUnaEstadia(
  crudo: unknown,
): Pedido<PedidoDeCancelarUnaEstadia> {
  const forma = leer(FORMA_DE_CANCELAR, crudo);
  return forma.ok
    ? ok({ estadiaId: forma.valor.estadiaId, motivo: forma.valor.motivo })
    : err("PEDIDO_INVALIDO");
}
