import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import { ES_UUID } from "../casos-de-uso/comun";
import type { DependenciasDeReservas, TxDeReservas } from "../casos-de-uso/contrato";
import type { ErrorDeReservas } from "../casos-de-uso/errores";
import type { Armado, ArmadoDeLaHabitacion, Cama } from "../persistencia/repositorio-de-armados";
import { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS as D } from "./declaraciones";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

const LECTURA = { aislamiento: "read committed", soloLectura: true } as const;

export type EntradaDeLaListaDeArmados = Readonly<{
  /** Además de los activos, los desactivados (no se borran). */
  incluirInactivos?: boolean | undefined;
}>;

export type ArmadoParaLaLista = Readonly<{
  armado: Armado;
  /** Las camas que ofrece hoy (activas), por orden. */
  camas: readonly Cama[];
}>;

/** El guard, que la empresa opere y la lectura: lo común de las consultas de este archivo. */
async function entrar(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeReservas,
  accion: "armados.ver" | "camas.ver" | "habitaciones.ver",
) {
  const permiso = await exigirAccion(dependencias.reglas, accion, () =>
    tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return permiso;
  return comprobarQueOpera(
    contexto.empresaId,
    await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
  );
}

function filtroDeInactivos(
  entrada: EntradaDeLaListaDeArmados,
): Resultado<boolean, ErrorDeReservas> {
  if (entrada.incluirInactivos !== undefined && typeof entrada.incluirInactivos !== "boolean") {
    return err("FILTRO_INVALIDO");
  }
  return ok(entrada.incluirInactivos === true);
}

/**
 * Las consultas de los armados y las camas (guards `armados.ver`, `camas.ver` y `habitaciones.ver`): son del catálogo de la empresa. `armadosDeLasHabitaciones` trae lo que admite cada
 * habitación de las sucursales del alcance de quien mira (o la pedida, si está en él). Solo leen.
 */
export function crearConsultasDeArmados(dependencias: DependenciasDeReservas) {
  return {
    listarArmados: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeLaListaDeArmados = {},
    ): Promise<R<readonly ArmadoParaLaLista[]>> => {
      const inactivos = filtroDeInactivos(entrada);
      if (!inactivos.ok) return inactivos;
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<readonly ArmadoParaLaLista[]>> => {
          const previo = await entrar(tx, contexto, dependencias, D.listarArmados.accion);
          if (!previo.ok) return previo;
          const armados = await tx.armados.listarArmados(contexto.empresaId, inactivos.valor);
          const camas = await tx.armados.listarCamas(contexto.empresaId, true);
          const ofrecidas = await tx.armados.camasDeLosArmados(contexto.empresaId);
          return ok(
            armados.map((armado) => ({
              armado,
              camas: ofrecidas
                .filter((o) => o.armadoId === armado.id && o.activa)
                .map((o) => camas.find((c) => c.id === o.camaId))
                .filter((c): c is Cama => c !== undefined),
            })),
          );
        },
      );
    },
    listarCamas: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeLaListaDeArmados = {},
    ): Promise<R<readonly Cama[]>> => {
      const inactivos = filtroDeInactivos(entrada);
      if (!inactivos.ok) return inactivos;
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<readonly Cama[]>> => {
          const previo = await entrar(tx, contexto, dependencias, D.listarCamas.accion);
          if (!previo.ok) return previo;
          return ok(await tx.armados.listarCamas(contexto.empresaId, inactivos.valor));
        },
      );
    },
    armadosDeLasHabitaciones: async (
      contexto: ContextoOperativo,
      entrada: Readonly<{ sucursalId?: string | undefined }> = {},
    ): Promise<R<readonly ArmadoDeLaHabitacion[]>> => {
      if (
        entrada.sucursalId !== undefined &&
        (typeof entrada.sucursalId !== "string" || !ES_UUID.test(entrada.sucursalId))
      ) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      const sucursal = entrada.sucursalId;
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<readonly ArmadoDeLaHabitacion[]>> => {
          const previo = await entrar(
            tx,
            contexto,
            dependencias,
            D.armadosDeLasHabitaciones.accion,
          );
          if (!previo.ok) return previo;
          const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
          let sucursales: readonly string[] | null;
          if (sucursal !== undefined) {
            const enAlcance = exigirSucursal(alcance, aSucursalId(sucursal));
            if (!enAlcance.ok) return enAlcance;
            sucursales = [sucursal];
          } else {
            sucursales = alcance === "TODAS" ? null : alcance.map(String);
          }
          return ok(await tx.armados.armadosDeLasHabitaciones(contexto.empresaId, sucursales));
        },
      );
    },
  };
}
