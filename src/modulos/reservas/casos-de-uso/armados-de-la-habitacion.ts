import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { dejarConstancia, ES_UUID, prepararCaso } from "./comun";
import type { DependenciasDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { armadoBloqueado } from "./armados";
import { habitacionBloqueada } from "./habitaciones";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

const sinRepetidos = (ids: readonly string[]): readonly string[] => [...new Set(ids)].sort();

export type EntradaDeDefinirCamasDelArmado = Readonly<{
  armadoId: string;
  /** El conjunto final de camas que ofrece el armado (las que no figuran se dejan de ofrecer). */
  camaIds: readonly string[];
}>;
export type SalidaDeDefinirCamasDelArmado = Readonly<{
  camasQueOfrece: readonly string[];
  yaEstaba: boolean;
}>;

/**
 * Definir qué camas ofrece un armado (guard `armados.editar`): el conjunto final. Las que se suman nacen activas (y una ya ofrecida pero desactivada se reactiva); las que no figuran se
 * desactivan, no se borran: las estadías que las tienen siguen siendo válidas. Una cama inactiva del catálogo no se puede sumar. Repetición (`YA_ESTABA`): pedir lo que ya ofrece no escribe
 * ni audita. Concurrencia: el armado se toma `FOR UPDATE`; dos definiciones a la vez se serializan y la segunda ve lo hecho por la primera.
 */
export function armarDefinirCamasDelArmado(dependencias: DependenciasDeReservas) {
  return async function definirCamasDelArmado(
    contexto: ContextoOperativo,
    entrada: EntradaDeDefinirCamasDelArmado,
  ): Promise<R<SalidaDeDefinirCamasDelArmado>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.armadoId)) return err("IDENTIFICADOR_INVALIDO");
    if (
      !Array.isArray(entrada.camaIds) ||
      !entrada.camaIds.every((c: unknown) => typeof c === "string" && ES_UUID.test(c))
    ) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const pedidas = sinRepetidos(entrada.camaIds);
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeDefinirCamasDelArmado>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "armados.editar");
          if (!previo.ok) return previo;
          const armado = await armadoBloqueado(tx, contexto, entrada.armadoId);
          if (!armado.ok) return armado;
          const ofrecidas = (await tx.armados.camasDeLosArmados(empresaId)).filter(
            (c) => c.armadoId === entrada.armadoId,
          );
          const activas = sinRepetidos(ofrecidas.filter((c) => c.activa).map((c) => c.camaId));
          if (activas.length === pedidas.length && activas.every((c, i) => c === pedidas[i])) {
            return ok({ camasQueOfrece: activas, yaEstaba: true });
          }
          // Cada cama que se pide tiene que existir y, si no se ofrecía activa, estar activa en el catálogo.
          for (const camaId of pedidas) {
            if (activas.includes(camaId)) continue;
            const cama = await tx.armados.camaPorId(empresaId, camaId);
            if (cama === null) return err("CAMA_NO_ENCONTRADA");
            if (!cama.activa) return err("CAMA_INACTIVA");
          }
          for (const camaId of pedidas) {
            const existente = ofrecidas.find((c) => c.camaId === camaId);
            if (existente === undefined) {
              await tx.armados.insertarCamaDelArmado(empresaId, {
                armadoId: entrada.armadoId,
                camaId,
                orden: 0,
                creadaPor: previo.valor.persona,
                dadaDeAltaEn: contexto.ahora,
              });
            } else if (!existente.activa) {
              await tx.armados.cambiarCamaDelArmado(empresaId, entrada.armadoId, camaId, true);
            }
          }
          for (const c of ofrecidas) {
            if (c.activa && !pedidas.includes(c.camaId)) {
              await tx.armados.cambiarCamaDelArmado(empresaId, entrada.armadoId, c.camaId, false);
            }
          }
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "CAMAS_DEL_ARMADO_DEFINIDAS",
            entidad: "armado",
            entidadId: entrada.armadoId,
            antes: { camas: [...activas] },
            despues: { camas: [...pedidas] },
          });
          return ok({ camasQueOfrece: pedidas, yaEstaba: false });
        },
      ),
      ["CAMA_NO_ENCONTRADA"],
    );
  };
}

export type EntradaDeDefinirArmadosDeLaHabitacion = Readonly<{
  habitacionId: string;
  /** El conjunto final de armados que admite la habitación (los que no figuran se dejan de admitir). */
  armadoIds: readonly string[];
}>;
export type SalidaDeDefinirArmadosDeLaHabitacion = Readonly<{
  armadosQueAdmite: readonly string[];
  yaEstaba: boolean;
}>;

/**
 * Definir qué armados admite una habitación (guard `habitaciones.editar`; la sucursal en el alcance): el conjunto final. Un armado se suma solo si está activo y sus plazas no superan
 * las del tipo de la habitación (la base lo impone: `ARMADO_EXCEDE_EL_TIPO`); uno que no figura se deja de admitir (no se borra) salvo que haya estadías abiertas (confirmadas o en casa)
 * con ese armado en esa habitación (`ARMADO_EN_USO_EN_LA_HABITACION`): lo ya reservado no se invalida. Repetición (`YA_ESTABA`): pedir lo que ya admite no escribe ni audita.
 * Concurrencia: la habitación se toma `FOR UPDATE` (cargar una estadía con armado en esa habitación hace lo mismo): dejar de admitir y reservar a la vez se serializan y no se cruzan.
 */
export function armarDefinirArmadosDeLaHabitacion(dependencias: DependenciasDeReservas) {
  return async function definirArmadosDeLaHabitacion(
    contexto: ContextoOperativo,
    entrada: EntradaDeDefinirArmadosDeLaHabitacion,
  ): Promise<R<SalidaDeDefinirArmadosDeLaHabitacion>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.habitacionId)) return err("IDENTIFICADOR_INVALIDO");
    if (
      !Array.isArray(entrada.armadoIds) ||
      !entrada.armadoIds.every((a: unknown) => typeof a === "string" && ES_UUID.test(a))
    ) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const pedidos = sinRepetidos(entrada.armadoIds);
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeDefinirArmadosDeLaHabitacion>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "habitaciones.editar",
          );
          if (!previo.ok) return previo;
          const habitacion = await habitacionBloqueada(tx, contexto, entrada.habitacionId);
          if (!habitacion.ok) return habitacion;
          const admitidos = (
            await tx.armados.armadosDeLasHabitaciones(empresaId, [habitacion.valor.sucursalId])
          ).filter((a) => a.habitacionId === entrada.habitacionId);
          const activos = sinRepetidos(admitidos.filter((a) => a.activa).map((a) => a.armadoId));
          if (activos.length === pedidos.length && activos.every((a, i) => a === pedidos[i])) {
            return ok({ armadosQueAdmite: activos, yaEstaba: true });
          }
          // Primero lo que se deja de admitir (con la verificación de uso), después lo que se suma.
          for (const a of admitidos) {
            if (!a.activa || pedidos.includes(a.armadoId)) continue;
            const enUso = await tx.armados.estadiasAbiertasConElArmado(
              empresaId,
              entrada.habitacionId,
              a.armadoId,
            );
            if (enUso > 0) return err("ARMADO_EN_USO_EN_LA_HABITACION");
          }
          for (const armadoId of pedidos) {
            if (activos.includes(armadoId)) continue;
            const armado = await tx.armados.armadoPorId(empresaId, armadoId);
            if (armado === null) return err("ARMADO_NO_ENCONTRADO");
            if (!armado.activo) return err("ARMADO_INACTIVO");
          }
          for (const a of admitidos) {
            if (a.activa && !pedidos.includes(a.armadoId)) {
              await tx.armados.cambiarArmadoDeLaHabitacion(
                empresaId,
                entrada.habitacionId,
                a.armadoId,
                false,
              );
            }
          }
          for (const armadoId of pedidos) {
            if (activos.includes(armadoId)) continue;
            const previa = admitidos.find((a) => a.armadoId === armadoId);
            if (previa === undefined) {
              await tx.armados.insertarArmadoDeLaHabitacion(empresaId, {
                sucursalId: habitacion.valor.sucursalId,
                habitacionId: entrada.habitacionId,
                armadoId,
                creadaPor: previo.valor.persona,
                dadaDeAltaEn: contexto.ahora,
              });
            } else {
              await tx.armados.cambiarArmadoDeLaHabitacion(
                empresaId,
                entrada.habitacionId,
                armadoId,
                true,
              );
            }
          }
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "ARMADOS_DE_LA_HABITACION_DEFINIDOS",
            entidad: "habitacion",
            entidadId: entrada.habitacionId,
            antes: { armados: [...activos] },
            despues: { armados: [...pedidos] },
          });
          return ok({ armadosQueAdmite: pedidos, yaEstaba: false });
        },
      ),
      ["ARMADO_EXCEDE_EL_TIPO", "ARMADO_NO_ENCONTRADO"],
    );
  };
}
