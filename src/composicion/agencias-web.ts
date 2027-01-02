import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { ConsultasDeAgencias, CasosDeUsoDeAgencias } from "../modulos/agencias/publico";
import { ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import {
  entradaDeAlta,
  entradaDeAnular,
  entradaDeCambio,
  entradaDeLiquidar,
  entradaDePoner,
  entradaDeQuitar,
} from "./entradas-de-agencias";
import { correrEnAgencias } from "./errores-de-agencias";

/**
 * Las pantallas de «Agencias y comisiones» (DEC-RES-221): lo que leen y lo que mandan. Cada cosa pasa por su caso de uso o consulta, que vuelve a pedir el permiso en el servidor; acá no se decide nada.
 * Leer no escribe. Repetir un pedido no duplica (el id lo fija la página).
 */
export type DependenciasDeAgenciasWeb = Readonly<{
  casosDeUso: () => CasosDeUsoDeAgencias;
  consultas: () => ConsultasDeAgencias;
  respuesta: DependenciasDeRespuesta;
}>;

const sinEntrada = () => ok(null);

type Salida<F extends (...a: never[]) => unknown> =
  Awaited<ReturnType<F>> extends infer R
    ? R extends Readonly<{ ok: true; valor: infer V }>
      ? V
      : never
    : never;

export type AgenciaEnPantalla = Salida<ConsultasDeAgencias["listarAgencias"]>[number];
export type AgenciaElegible = Salida<ConsultasDeAgencias["agenciasParaElegir"]>[number];
export type HabitacionEnPantalla = Salida<ConsultasDeAgencias["agenciasDeLaReserva"]>[number];
export type PendienteEnPantalla = Salida<ConsultasDeAgencias["pendientesDeLiquidar"]>;
export type LiquidacionEnPantalla = Readonly<{
  id: string;
  agencia: string | null;
  habitaciones: number;
  importeCalculado: string;
  importe: string;
  motivoDeAjuste: string | null;
  liquidadaEn: Date;
  anuladaEn: Date | null;
  motivoDeAnulacion: string | null;
  calculadoHoy: string | null;
}>;

export const leerLasAgencias = (
  d: DependenciasDeAgenciasWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly AgenciaEnPantalla[]>> =>
  correrEnAgencias(
    d.respuesta,
    sinEntrada(),
    () => d.consultas().listarAgencias(contexto),
    (a) => a,
  );

export const leerAgenciasParaElegir = (
  d: DependenciasDeAgenciasWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly AgenciaElegible[]>> =>
  correrEnAgencias(
    d.respuesta,
    sinEntrada(),
    () => d.consultas().agenciasParaElegir(contexto),
    (a) => a,
  );

export const leerAgenciasDeLaReserva = (
  d: DependenciasDeAgenciasWeb,
  contexto: ContextoOperativo,
  estadiaId: string,
): Promise<Respuesta<readonly HabitacionEnPantalla[]>> =>
  correrEnAgencias(
    d.respuesta,
    ok(estadiaId),
    (id) => d.consultas().agenciasDeLaReserva(contexto, { estadiaId: id }),
    (h) => h,
  );

export const leerPendientes = (
  d: DependenciasDeAgenciasWeb,
  contexto: ContextoOperativo,
  agenciaId: string,
  sucursalId: string,
): Promise<Respuesta<PendienteEnPantalla>> =>
  correrEnAgencias(
    d.respuesta,
    ok({ agenciaId, sucursalId }),
    (entrada) => d.consultas().pendientesDeLiquidar(contexto, entrada),
    (p) => p,
  );

export const leerLasLiquidaciones = (
  d: DependenciasDeAgenciasWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly LiquidacionEnPantalla[]>> =>
  correrEnAgencias(
    d.respuesta,
    sinEntrada(),
    () => d.consultas().listarLiquidaciones(contexto),
    (lista) =>
      lista.map((l) => ({
        id: l.id,
        agencia: l.agencia,
        habitaciones: l.habitaciones,
        importeCalculado: l.importeCalculado,
        importe: l.importe,
        motivoDeAjuste: l.motivoDeAjuste,
        liquidadaEn: l.liquidadaEn,
        anuladaEn: l.anuladaEn,
        motivoDeAnulacion: l.motivoDeAnulacion,
        calculadoHoy: l.calculadoHoy,
      })),
  );

export const cargarLaAgencia = (
  d: DependenciasDeAgenciasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<null>> =>
  correrEnAgencias(
    d.respuesta,
    entradaDeAlta(crudo),
    (e) => d.casosDeUso().darDeAltaAgencia(contexto, e),
    () => null,
  );

export const cambiarLaAgencia = (
  d: DependenciasDeAgenciasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<null>> =>
  correrEnAgencias(
    d.respuesta,
    entradaDeCambio(crudo),
    (e) => d.casosDeUso().cambiarAgencia(contexto, e),
    () => null,
  );

export const ponerLaAgencia = (
  d: DependenciasDeAgenciasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<null>> =>
  correrEnAgencias(
    d.respuesta,
    entradaDePoner(crudo),
    (e) =>
      d.casosDeUso().ponerAgencia(contexto, {
        agenciaId: e.agenciaId,
        donde: { estadiaId: e.estadiaId, todaLaReserva: e.todaLaReserva },
      }),
    () => null,
  );

export const quitarLaAgencia = (
  d: DependenciasDeAgenciasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<null>> =>
  correrEnAgencias(
    d.respuesta,
    entradaDeQuitar(crudo),
    (e) =>
      d.casosDeUso().quitarAgencia(contexto, {
        donde: { estadiaId: e.estadiaId, todaLaReserva: e.todaLaReserva },
      }),
    () => null,
  );

export const liquidarLaComision = (
  d: DependenciasDeAgenciasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<null>> =>
  correrEnAgencias(
    d.respuesta,
    entradaDeLiquidar(crudo),
    (e) => d.casosDeUso().liquidar(contexto, e),
    () => null,
  );

export const anularLaLiquidacion = (
  d: DependenciasDeAgenciasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<null>> =>
  correrEnAgencias(
    d.respuesta,
    entradaDeAnular(crudo),
    (e) => d.casosDeUso().anularLiquidacion(contexto, e),
    () => null,
  );
