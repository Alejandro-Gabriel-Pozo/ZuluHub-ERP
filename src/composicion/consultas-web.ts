import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { CasosDeUsoDeReservas, ConsultasDeReservas } from "../modulos/reservas/publico";
import { ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import {
  entradaDeAtender,
  entradaDeCargar,
  entradaDeCliente,
  entradaDeDescartar,
} from "./entradas-de-consultas";
import { correrEnConsultas } from "./errores-de-consultas";

/**
 * Las pantallas de «Consultas» de alojamiento: lo que leen y lo que mandan. Cada cosa pasa por su caso de uso o
 * consulta, que vuelve a pedir el permiso en el servidor; acá no se decide nada. Leer no escribe.
 */
export type DependenciasDeConsultasWeb = Readonly<{
  casosDeUso: () => CasosDeUsoDeReservas;
  consultas: () => ConsultasDeReservas;
  respuesta: DependenciasDeRespuesta;
}>;

type Salida<F extends (...a: never[]) => unknown> =
  Awaited<ReturnType<F>> extends infer R
    ? R extends Readonly<{ ok: true; valor: infer V }>
      ? V
      : never
    : never;

export type BandejaEnPantalla = Salida<ConsultasDeReservas["listarConsultas"]>;
export type ConsultaEnPantalla = Salida<ConsultasDeReservas["verConsulta"]>;
export type FichasParecidasEnPantalla = Salida<ConsultasDeReservas["fichasParecidasDeConsulta"]>;

export const leerLaBandeja = (
  d: DependenciasDeConsultasWeb,
  contexto: ContextoOperativo,
  descartadas: boolean,
): Promise<Respuesta<BandejaEnPantalla>> =>
  correrEnConsultas(
    d.respuesta,
    ok(descartadas ? ["DESCARTADA"] : ["NUEVA", "EN_SEGUIMIENTO"]),
    (estados) => d.consultas().listarConsultas(contexto, { estados }),
    (b) => b,
  );

export const leerLaConsulta = (
  d: DependenciasDeConsultasWeb,
  contexto: ContextoOperativo,
  consultaId: string,
): Promise<Respuesta<ConsultaEnPantalla>> =>
  correrEnConsultas(
    d.respuesta,
    ok(consultaId),
    (id) => d.consultas().verConsulta(contexto, { consultaId: id }),
    (c) => c,
  );

export const leerLasFichasParecidas = (
  d: DependenciasDeConsultasWeb,
  contexto: ContextoOperativo,
  consultaId: string,
): Promise<Respuesta<FichasParecidasEnPantalla>> =>
  correrEnConsultas(
    d.respuesta,
    ok(consultaId),
    (id) => d.consultas().fichasParecidasDeConsulta(contexto, { consultaId: id }),
    (f) => f,
  );

export const cargarLaConsulta = (
  d: DependenciasDeConsultasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<null>> =>
  correrEnConsultas(
    d.respuesta,
    entradaDeCargar(crudo),
    (pedido) => d.casosDeUso().cargarConsulta(contexto, pedido),
    () => null,
  );

export const atenderLaConsulta = (
  d: DependenciasDeConsultasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<null>> =>
  correrEnConsultas(
    d.respuesta,
    entradaDeAtender(crudo),
    (pedido) => d.casosDeUso().seguirConsulta(contexto, pedido),
    () => null,
  );

export const descartarLaConsulta = (
  d: DependenciasDeConsultasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<null>> =>
  correrEnConsultas(
    d.respuesta,
    entradaDeDescartar(crudo),
    (pedido) => d.casosDeUso().descartarConsulta(contexto, pedido),
    () => null,
  );

export const crearElClienteDeLaConsulta = (
  d: DependenciasDeConsultasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<null>> =>
  correrEnConsultas(
    d.respuesta,
    entradaDeCliente(crudo),
    (pedido) => d.casosDeUso().crearClienteDeConsulta(contexto, pedido),
    () => null,
  );
