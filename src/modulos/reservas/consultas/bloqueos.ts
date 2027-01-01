import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import { ES_UUID, hoyDelPedido } from "../casos-de-uso/comun";
import type { DependenciasDeReservas } from "../casos-de-uso/contrato";
import type { ErrorDeReservas } from "../casos-de-uso/errores";
import { esPorHora, terminado } from "../dominio/bloqueos";
import type { BloqueoDeLaLista } from "../persistencia/repositorio-de-bloqueos";
import { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS as D } from "./declaraciones";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

const UN_DIA_EN_MS = 86_400_000;

function estadoDe(b: BloqueoDeLaLista, hoy: string, ahora: Date): BloqueoParaLaLista["estado"] {
  if (b.levantadoDesde !== null) return "LEVANTADO";
  return esPorHora(b) && terminado(b, hoy, ahora) ? "TERMINADO" : "VIGENTE";
}

const LECTURA = { aislamiento: "read committed", soloLectura: true } as const;

export type EntradaDeLaListaDeBloqueos = Readonly<{
  /** Además de los vigentes, los levantados (no se borran). */
  incluirLevantados?: boolean | undefined;
  /** Además, los de hora que terminaron solos en las últimas 24 horas (los levantados no cuentan como terminados; uno sin fin no termina). */
  incluirTerminados?: boolean | undefined;
  /** Solo esa sucursal (la de trabajo de la pantalla): con forma de id y en el alcance de quien mira; sin él, todas las del alcance. */
  sucursalId?: string | undefined;
}>;

export type BloqueoParaLaLista = Readonly<{
  bloqueo: BloqueoDeLaLista;
  /** `VIGENTE`: sin levantar y sin terminar; `LEVANTADO`: se levantó (las noches ya pasadas siguen bloqueadas); `TERMINADO`: uno de hora que llegó a su fin (solo si se piden). */
  estado: "VIGENTE" | "LEVANTADO" | "TERMINADO";
  /** Las noches que cubre el bloqueo cargado (`hasta` − `desde`). */
  noches: number;
}>;

/**
 * La lista de bloqueos (guard `bloqueos.ver`; solo las sucursales del alcance de quien mira, o la pedida si está en él): los vigentes y, si se piden, los levantados. Un bloqueo que ya terminó
 * sin levantarse no figura. Solo lee.
 */
export function crearConsultasDeBloqueos(dependencias: DependenciasDeReservas) {
  return {
    listarBloqueos: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeLaListaDeBloqueos = {},
    ): Promise<R<readonly BloqueoParaLaLista[]>> => {
      if (
        entrada.incluirLevantados !== undefined &&
        typeof entrada.incluirLevantados !== "boolean"
      ) {
        return err("FILTRO_INVALIDO");
      }
      if (
        entrada.sucursalId !== undefined &&
        (typeof entrada.sucursalId !== "string" || !ES_UUID.test(entrada.sucursalId))
      ) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      if (
        entrada.incluirTerminados !== undefined &&
        typeof entrada.incluirTerminados !== "boolean"
      ) {
        return err("FILTRO_INVALIDO");
      }
      const hoy = hoyDelPedido(contexto);
      if (!hoy.ok) return hoy;
      const sucursal = entrada.sucursalId;
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<readonly BloqueoParaLaLista[]>> => {
          const permiso = await exigirAccion(dependencias.reglas, D.listarBloqueos.accion, () =>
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
          const filas = await tx.bloqueos.listar(
            contexto.empresaId,
            sucursales,
            entrada.incluirLevantados === true,
            hoy.valor,
            contexto.ahora,
            entrada.incluirTerminados === true
              ? new Date(contexto.ahora.getTime() - UN_DIA_EN_MS)
              : undefined,
          );
          return ok(
            filas.map((bloqueo) => ({
              bloqueo,
              estado: estadoDe(bloqueo, hoy.valor, contexto.ahora),
              noches: bloqueo.noches,
            })),
          );
        },
      );
    },
  };
}
