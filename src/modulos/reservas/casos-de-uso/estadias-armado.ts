import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  exigirQueLaHabitacionAdmita,
  formaDelPedidoDeArmado,
  resolverArmadoYCama,
  type PedidoDeArmado,
} from "./armado-de-la-estadia";
import { dejarConstancia, ES_UUID, prepararCaso } from "./comun";
import type { DependenciasDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { estadiaBloqueada, type SalidaDeEditarEstadia } from "./estadias";
import { habitacionBloqueada } from "./habitaciones";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeCambiarArmadoDeLaEstadia = PedidoDeArmado &
  Readonly<{
    estadiaId: string;
    /** La versión que vio quien cambia: si cambió mientras tanto, no se pisa. */
    versionEsperada: number;
  }>;

/**
 * Cambiar el armado y la cama de una estadía abierta, confirmada o en casa (guard `estadias.editar`; la sucursal en el alcance): el armado se elige entre los activos y que admiten sus
 * habitaciones, y la cama entre las que ese armado ofrece (si ofrece una sola, se completa; sin armado, sin cama). Todo el pedido se revalida dentro de la transacción y deja constancia con
 * el antes y el después. Repetición (`SIN_CAMBIOS`): pedir lo que ya tiene devuelve `yaEstaba` sin escribir ni auditar, aunque la versión sea vieja. Concurrencia: la estadía y sus habitaciones
 * se toman `FOR UPDATE` (siempre estadía primero, y las habitaciones por id ascendente); control de versión (`VERSION_DESACTUALIZADA`).
 */
export function armarCambiarArmadoDeLaEstadia(dependencias: DependenciasDeReservas) {
  return async function cambiarArmadoDeLaEstadia(
    contexto: ContextoOperativo,
    entrada: EntradaDeCambiarArmadoDeLaEstadia,
  ): Promise<R<SalidaDeEditarEstadia>> {
    if (!ES_UUID.test(entrada.estadiaId)) return err("IDENTIFICADOR_INVALIDO");
    if (!Number.isSafeInteger(entrada.versionEsperada) || entrada.versionEsperada < 1) {
      return err("VERSION_DESACTUALIZADA");
    }
    const forma = formaDelPedidoDeArmado(entrada);
    if (!forma.ok) return forma;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeEditarEstadia>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "estadias.editar");
          if (!previo.ok) return previo;
          const actual = await estadiaBloqueada(tx, contexto, entrada.estadiaId);
          if (!actual.ok) return actual;
          const e = actual.valor;
          if (e.estado !== "CONFIRMADA" && e.estado !== "EN_CASA") return err("ESTADIA_CERRADA");
          const elegido = await resolverArmadoYCama(tx, contexto, entrada);
          if (!elegido.ok) return elegido;
          if (e.armadoId === elegido.valor.armadoId && e.camaId === elegido.valor.camaId) {
            return ok({ estadia: e, yaEstaba: true });
          }
          if (e.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
          // Las habitaciones donde se aloja (por id ascendente) tienen que admitir el armado nuevo.
          const tramos = await tx.estadias.ocupacionesVigentes(contexto.empresaId, e.id);
          const habitaciones = [...new Set(tramos.map((t) => t.habitacionId))].sort();
          for (const habitacionId of habitaciones) {
            const bloqueada = await habitacionBloqueada(tx, contexto, habitacionId);
            if (!bloqueada.ok) return bloqueada;
            const admite = await exigirQueLaHabitacionAdmita(
              tx,
              contexto,
              habitacionId,
              elegido.valor.armadoId,
            );
            if (!admite.ok) return admite;
          }
          const cambiada = await tx.estadias.cambiarArmadoYCama(
            contexto.empresaId,
            e.id,
            e.version,
            elegido.valor,
          );
          if (cambiada === null) return err("VERSION_DESACTUALIZADA");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "ESTADIA_ARMADO_CAMBIADO",
            entidad: "estadia",
            entidadId: e.id,
            antes: { armadoId: e.armadoId, camaId: e.camaId },
            despues: { armadoId: cambiada.armadoId, camaId: cambiada.camaId },
          });
          return ok({ estadia: cambiada, yaEstaba: false });
        },
      ),
      [
        "ARMADO_NO_ENCONTRADO",
        "CAMA_NO_OFRECIDA",
        "ESTADIA_CERRADA",
        "HABITACION_NO_ADMITE_ARMADO",
      ],
    );
  };
}
