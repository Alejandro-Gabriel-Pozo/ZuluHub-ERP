import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import { ES_UUID, hoyDelPedido } from "../casos-de-uso/comun";
import { unirTramos } from "../dominio/bloqueos";
import type { DependenciasDeReservas } from "../casos-de-uso/contrato";
import type { ErrorDeReservas } from "../casos-de-uso/errores";
import {
  esEstadoDeEstadia,
  type EstadiaDeLaLista,
  type EstadiaParaResolver,
  type EstadoDeEstadia,
  type OcupacionDeEstadia,
} from "../persistencia/repositorio-de-estadias";
import { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS as D } from "./declaraciones";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

const LECTURA = { aislamiento: "read committed", soloLectura: true } as const;

export type EntradaDeLaListaDeEstadias = Readonly<{
  /** Solo esa sucursal (la de trabajo de la pantalla): con forma de id y en el alcance de quien mira; sin él, todas las del alcance. */
  sucursalId?: string | undefined;
  /** Solo estos estados; sin dato, todos. */
  estados?: readonly string[] | undefined;
  /** Las que tienen alguna noche en `[desde, hasta)` (`AAAA-MM-DD`); sin dato, sin tope. */
  desde?: string | undefined;
  hasta?: string | undefined;
}>;

export type EstadiaParaLaLista = Readonly<{ estadia: EstadiaDeLaLista }>;

export type EntradaDeLaFichaDeEstadia = Readonly<{ estadiaId: string }>;
export type FichaDeEstadia = Readonly<{
  estadia: EstadiaDeLaLista;
  /** Los tramos vigentes por habitación (más de uno si se cambió de habitación con el huésped adentro). */
  tramos: readonly Omit<OcupacionDeEstadia, "bajoBloqueoId">[];
}>;

/**
 * Las consultas de estadías (guard `estadias.ver`; solo las sucursales del alcance de quien mira, o la pedida si está en él). La lista admite filtrar por estados y por las noches que cubre;
 * la ficha trae además los tramos por habitación. Solo leen.
 */
export function crearConsultasDeEstadias(dependencias: DependenciasDeReservas) {
  return {
    listarEstadias: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeLaListaDeEstadias = {},
    ): Promise<R<readonly EstadiaParaLaLista[]>> => {
      if (
        entrada.sucursalId !== undefined &&
        (typeof entrada.sucursalId !== "string" || !ES_UUID.test(entrada.sucursalId))
      ) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      let estados: readonly EstadoDeEstadia[] | undefined;
      if (entrada.estados !== undefined) {
        if (!Array.isArray(entrada.estados) || !entrada.estados.every(esEstadoDeEstadia)) {
          return err("FILTRO_INVALIDO");
        }
        estados = entrada.estados;
      }
      const filtro: { desde?: string; hasta?: string } = {};
      for (const campo of ["desde", "hasta"] as const) {
        const valor = entrada[campo];
        if (valor === undefined) continue;
        const fecha = typeof valor === "string" ? fechaCivilDesdeTexto(valor) : null;
        if (fecha === null || !fecha.ok) return err("FILTRO_INVALIDO");
        filtro[campo] = fecha.valor;
      }
      const sucursal = entrada.sucursalId;
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<readonly EstadiaParaLaLista[]>> => {
          const permiso = await exigirAccion(dependencias.reglas, D.listarEstadias.accion, () =>
            tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const opera = comprobarQueOpera(
            contexto.empresaId,
            await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
          );
          if (!opera.ok) return opera;
          const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
          let sucursales: readonly string[] | null;
          if (sucursal !== undefined) {
            const enAlcance = exigirSucursal(alcance, aSucursalId(sucursal));
            if (!enAlcance.ok) return enAlcance;
            sucursales = [sucursal];
          } else {
            sucursales = alcance === "TODAS" ? null : alcance.map(String);
          }
          const filas = await tx.estadias.listar(contexto.empresaId, sucursales, {
            estados,
            desde: filtro.desde,
            hasta: filtro.hasta,
          });
          return ok(filas.map((estadia) => ({ estadia })));
        },
      );
    },
    /** Las estadías abiertas con noches bajo un bloqueo, de hoy en adelante («Para resolver»; acta A-112 punto 11). */
    listarParaResolver: async (
      contexto: ContextoOperativo,
      entrada: Readonly<{ sucursalId: string }>,
    ): Promise<R<readonly EstadiaParaResolver[]>> => {
      if (typeof entrada.sucursalId !== "string" || !ES_UUID.test(entrada.sucursalId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      const hoy = hoyDelPedido(contexto);
      if (!hoy.ok) return hoy;
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<readonly EstadiaParaResolver[]>> => {
          const permiso = await exigirAccion(dependencias.reglas, D.listarParaResolver.accion, () =>
            tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const opera = comprobarQueOpera(
            contexto.empresaId,
            await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
          );
          if (!opera.ok) return opera;
          const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
          const enAlcance = exigirSucursal(alcance, aSucursalId(entrada.sucursalId));
          if (!enAlcance.ok) return enAlcance;
          return ok(
            await tx.estadias.paraResolver(contexto.empresaId, [entrada.sucursalId], hoy.valor),
          );
        },
      );
    },
    verEstadia: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeLaFichaDeEstadia,
    ): Promise<R<FichaDeEstadia>> => {
      if (typeof entrada.estadiaId !== "string" || !ES_UUID.test(entrada.estadiaId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<FichaDeEstadia>> => {
          const permiso = await exigirAccion(dependencias.reglas, D.verEstadia.accion, () =>
            tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const opera = comprobarQueOpera(
            contexto.empresaId,
            await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
          );
          if (!opera.ok) return opera;
          const estadia = await tx.estadias.deLaListaPorId(contexto.empresaId, entrada.estadiaId);
          if (estadia === null) return err("ESTADIA_NO_ENCONTRADA");
          const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
          const enAlcance = exigirSucursal(alcance, aSucursalId(estadia.sucursalId));
          if (!enAlcance.ok) return enAlcance;
          const tramos = await tx.estadias.ocupacionesVigentes(contexto.empresaId, estadia.id);
          return ok({ estadia, tramos: unirTramos(tramos) });
        },
      );
    },
  };
}
