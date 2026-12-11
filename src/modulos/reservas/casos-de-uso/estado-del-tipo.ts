import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { dejarConstancia, ES_UUID, prepararCaso } from "./comun";
import type { DependenciasDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { tipoBloqueado, type SalidaDeCambioDeTipo } from "./tipos-de-habitacion";

/** Desactivar y reactivar un tipo de habitación. */
type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeCambiarEstadoDeTipo = Readonly<{ tipoId: string; versionEsperada: number }>;

/**
 * Desactivar un tipo (guard `tipos_de_habitacion.desactivar`; la sucursal del tipo en el alcance): no se borra; deja de ofrecerse y de poder asignarse a habitaciones. Se
 * desactiva aunque tenga habitaciones (dueño, 11/12/2026): esas habitaciones siguen con su tipo y se las puede pasar a otro con una vigencia nueva. El tipo se toma `FOR UPDATE`
 * y la base lo toma `FOR SHARE` al asignarlo: desactivar y asignar a la vez se serializan y nunca nace una asignación a un tipo ya inactivo. Repetición (`YA_ESTABA`): desactivar uno ya inactivo devuelve lo vigente, sin escribir ni auditar.
 */
export function armarDesactivarTipoDeHabitacion(dependencias: DependenciasDeReservas) {
  return async function desactivarTipoDeHabitacion(
    contexto: ContextoOperativo,
    entrada: EntradaDeCambiarEstadoDeTipo,
  ): Promise<R<SalidaDeCambioDeTipo>> {
    if (!ES_UUID.test(entrada.tipoId)) return err("IDENTIFICADOR_INVALIDO");
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeCambioDeTipo>> => {
        const previo = await prepararCaso(
          tx,
          contexto,
          dependencias.reglas,
          "tipos_de_habitacion.desactivar",
        );
        if (!previo.ok) return previo;
        const actual = await tipoBloqueado(tx, contexto, entrada.tipoId);
        if (!actual.ok) return actual;
        const tipo = actual.valor;
        if (!tipo.activa) return ok({ tipo, yaEstaba: true });
        if (tipo.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
        const cambiado = await tx.tiposDeHabitacion.cambiarActiva(
          contexto.empresaId,
          tipo.id,
          tipo.version,
          false,
        );
        if (cambiado === null) return err("VERSION_DESACTUALIZADA");
        await dejarConstancia(tx, contexto, previo.valor.persona, {
          accion: "TIPO_DE_HABITACION_DESACTIVADO",
          entidad: "tipo_de_habitacion",
          entidadId: tipo.id,
          antes: { activa: true },
          despues: { activa: false },
        });
        return ok({ tipo: cambiado, yaEstaba: false });
      },
    );
  };
}

/**
 * Reactivar un tipo desactivado (guard `tipos_de_habitacion.reactivar`; la sucursal del tipo en el alcance). Repetición (`YA_ESTABA`): reactivar uno ya activo devuelve lo
 * vigente, sin escribir ni auditar.
 */
export function armarReactivarTipoDeHabitacion(dependencias: DependenciasDeReservas) {
  return async function reactivarTipoDeHabitacion(
    contexto: ContextoOperativo,
    entrada: EntradaDeCambiarEstadoDeTipo,
  ): Promise<R<SalidaDeCambioDeTipo>> {
    if (!ES_UUID.test(entrada.tipoId)) return err("IDENTIFICADOR_INVALIDO");
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeCambioDeTipo>> => {
        const previo = await prepararCaso(
          tx,
          contexto,
          dependencias.reglas,
          "tipos_de_habitacion.reactivar",
        );
        if (!previo.ok) return previo;
        const actual = await tipoBloqueado(tx, contexto, entrada.tipoId);
        if (!actual.ok) return actual;
        const tipo = actual.valor;
        if (tipo.activa) return ok({ tipo, yaEstaba: true });
        if (tipo.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
        const cambiado = await tx.tiposDeHabitacion.cambiarActiva(
          contexto.empresaId,
          tipo.id,
          tipo.version,
          true,
        );
        if (cambiado === null) return err("VERSION_DESACTUALIZADA");
        await dejarConstancia(tx, contexto, previo.valor.persona, {
          accion: "TIPO_DE_HABITACION_REACTIVADO",
          entidad: "tipo_de_habitacion",
          entidadId: tipo.id,
          antes: { activa: false },
          despues: { activa: true },
        });
        return ok({ tipo: cambiado, yaEstaba: false });
      },
    );
  };
}
