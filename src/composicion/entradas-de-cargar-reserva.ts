import { z } from "zod";
import { HABITACIONES_DE_UNA_RESERVA } from "../modulos/reservas/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { identificador, leer, texto } from "./entradas-de-facturacion";
import { DIGITOS, FECHA } from "./entradas-de-reservas";

/**
 * La entrada de la pantalla «Cargar reserva» (Reservas; maqueta v1, DEC-RES-043): de lo que manda el formulario a lo que acepta el caso de uso `crearReserva`. Pura: sin base ni servidor.
 *
 * Lista de permitidos: solo se leen las claves que declara el esquema (la empresa, la persona y la sucursal no se pueden mandar: las fija el servidor). Esta capa dice si el dato tiene la FORMA
 * pedida (ids, fechas `aaaa-mm-dd`, adultos y menores de uno o dos dígitos, a lo sumo `HABITACIONES_DE_UNA_RESERVA.maximo` habitaciones); si el titular, el documento, el importe o las noches son
 * válidos lo decide el dominio dentro de la transacción. Lo opcional que no se manda queda sin dato. El armado es obligatorio en esta pantalla (en el servidor es opcional); la cama puede faltar:
 * si el armado ofrece una sola, el servidor la completa.
 *
 *  - **La clave de creación es el id de la reserva y cada habitación lleva el id de su estadía**: los fija la página, no el navegador (mismo id y mismo contenido devuelven lo ya cargado).
 *  - **El importe pactado es texto**: nunca un número de JavaScript (ADR-006); su forma la comprueba el dominio.
 * Chequeo: `entradas-de-cargar-reserva.test.ts`.
 */

const FORMA_DE_UNA_HABITACION = z.object({
  id: identificador,
  habitacionId: identificador,
  entrada: FECHA,
  salida: FECHA,
  armadoId: identificador,
  camaId: identificador.optional(),
  adultos: DIGITOS,
  menores: DIGITOS,
  importePactado: texto.optional(),
});

const FORMA_DE_CREAR_RESERVA = z.object({
  claveDeCreacion: identificador,
  titular: texto,
  telefono: texto.optional(),
  email: texto.optional(),
  documentoTipo: texto.optional(),
  documentoNumero: texto.optional(),
  nota: texto.optional(),
  habitaciones: z.array(FORMA_DE_UNA_HABITACION).max(HABITACIONES_DE_UNA_RESERVA.maximo),
});

export type PedidoDeUnaHabitacionDeLaReserva = Readonly<{
  id: string;
  habitacionId: string;
  entrada: string;
  salida: string;
  armadoId: string;
  camaId: string | undefined;
  adultos: number;
  menores: number;
  importePactado: string | undefined;
}>;

export type PedidoDeCrearReserva = Readonly<{
  claveDeCreacion: string;
  titular: string;
  telefono: string | undefined;
  email: string | undefined;
  documentoTipo: string | undefined;
  documentoNumero: string | undefined;
  nota: string | undefined;
  habitaciones: readonly PedidoDeUnaHabitacionDeLaReserva[];
}>;

export function leerElPedidoDeCrearReserva(
  crudo: unknown,
): Resultado<PedidoDeCrearReserva, "PEDIDO_INVALIDO"> {
  const forma = leer(FORMA_DE_CREAR_RESERVA, crudo);
  if (!forma.ok) return err("PEDIDO_INVALIDO");
  const v = forma.valor;
  return ok({
    claveDeCreacion: v.claveDeCreacion,
    titular: v.titular,
    telefono: v.telefono,
    email: v.email,
    documentoTipo: v.documentoTipo,
    documentoNumero: v.documentoNumero,
    nota: v.nota,
    habitaciones: v.habitaciones.map((h) => ({
      id: h.id,
      habitacionId: h.habitacionId,
      entrada: h.entrada,
      salida: h.salida,
      armadoId: h.armadoId,
      camaId: h.camaId,
      adultos: Number(h.adultos),
      menores: Number(h.menores),
      importePactado: h.importePactado,
    })),
  });
}
