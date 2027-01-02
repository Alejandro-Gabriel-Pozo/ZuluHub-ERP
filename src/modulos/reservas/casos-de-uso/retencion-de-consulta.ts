import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  consultaAbierta,
  HORAS_DE_RETENCION_SUPUESTAS,
  HORAS_MAXIMAS_DE_RETENCION,
  vencimientoSupuesto,
} from "../dominio/consulta-de-alojamiento";
import type { Retencion } from "../persistencia/repositorio-de-consultas";
import { dejarConstancia, ES_UUID, exigirLaSucursal, hoyDelPedido, prepararCaso } from "./comun";
import type { DependenciasDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { habitacionBloqueada } from "./habitaciones";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeRetenerHabitacion = Readonly<{
  /** Lo genera la pantalla por intento: es el id de la retención y la clave de idempotencia. */
  id: string;
  consultaId: string;
  habitacionId: string;
  /** Entre 1 y 168; sin dato, 24 (DEC-RES-229). */
  horas?: number | undefined;
}>;
export type SalidaDeRetenerHabitacion = Readonly<{ retencion: Retencion; yaExistia: boolean }>;

/**
 * Retener una habitación para las noches de una consulta abierta, hasta un vencimiento (guard `consultas.atender`; la
 * sucursal en el alcance). Vencida, deja de ocupar sola. Repetición (`CLAVE_DE_IDEMPOTENCIA`): el mismo id devuelve la
 * ya hecha. Orden de candados: consulta y después habitación, como al reservar.
 */
export function armarRetenerHabitacion(dependencias: DependenciasDeReservas) {
  return async function retenerHabitacion(
    contexto: ContextoOperativo,
    entrada: EntradaDeRetenerHabitacion,
  ): Promise<R<SalidaDeRetenerHabitacion>> {
    const { empresaId } = contexto;
    const { id, consultaId, habitacionId } = entrada;
    if (![id, consultaId, habitacionId].every((v) => ES_UUID.test(v))) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const horas = entrada.horas ?? HORAS_DE_RETENCION_SUPUESTAS;
    if (!Number.isInteger(horas) || horas < 1 || horas > HORAS_MAXIMAS_DE_RETENCION) {
      return err("HORA_INVALIDA");
    }
    const hoy = hoyDelPedido(contexto);
    if (!hoy.ok) return hoy;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeRetenerHabitacion>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "consultas.atender");
          if (!previo.ok) return previo;
          // Saca una habitación de la venta: pide además poder cargar reservas (DEC-RES-228).
          const reserva = await prepararCaso(tx, contexto, dependencias.reglas, "estadias.crear");
          if (!reserva.ok) return reserva;
          const consulta = await tx.consultas.bloquear(empresaId, consultaId);
          if (consulta === null) return err("CONSULTA_NO_ENCONTRADA");
          const alcance = await exigirLaSucursal(tx, contexto, consulta.sucursalId);
          if (!alcance.ok) return alcance;
          const habitacion = await habitacionBloqueada(tx, contexto, habitacionId);
          if (!habitacion.ok) return habitacion;
          if (habitacion.valor.sucursalId !== consulta.sucursalId) {
            return err("HABITACION_NO_ENCONTRADA");
          }
          const repetida = async (): Promise<R<SalidaDeRetenerHabitacion>> => {
            const hecha = await tx.consultas.retencionPorId(empresaId, id);
            return hecha?.consultaId === consultaId && hecha.habitacionId === habitacionId
              ? ok({ retencion: hecha, yaExistia: true })
              : err("CLAVE_REUTILIZADA");
          };
          if ((await tx.consultas.retencionPorId(empresaId, id)) !== null) return repetida();
          if (!consultaAbierta(consulta.estado)) return err("TRANSICION_NO_PERMITIDA");
          if (consulta.salida <= hoy.valor) return err("RANGO_DE_NOCHES_INVALIDO");
          const { activoDesde, inactivoDesde } = habitacion.valor;
          if (consulta.entrada < activoDesde) return err("HABITACION_AUN_NO_ACTIVA");
          if (inactivoDesde !== null && inactivoDesde < consulta.salida) {
            return err("HABITACION_DADA_DE_BAJA");
          }
          const venceEn = vencimientoSupuesto(contexto.ahora, horas);
          const escrita = await tx.consultas.retener(empresaId, {
            id,
            consultaId,
            sucursalId: consulta.sucursalId,
            habitacionId,
            desde: consulta.entrada,
            hasta: consulta.salida,
            venceEn,
            creadaEn: contexto.ahora,
          });
          if (!escrita) return repetida();
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "HABITACION_RETENIDA",
            entidad: "consulta",
            entidadId: consultaId,
            despues: {
              retencionId: id,
              habitacionId,
              desde: consulta.entrada,
              hasta: consulta.salida,
              venceEn: venceEn.toISOString(),
            },
          });
          return ok({
            retencion: { id, consultaId, habitacionId, venceEn, vigente: true },
            yaExistia: false,
          });
        },
      ),
      ["RECURSO_OCUPADO", "HABITACION_NO_ENCONTRADA", "RANGO_DE_NOCHES_INVALIDO"],
    );
  };
}

export type SalidaDeLiberarRetencion = Readonly<{ liberadas: number; yaEstaba: boolean }>;

/** Soltar lo que una consulta retiene (guard `consultas.atender`). Repetición (`YA_ESTABA`): no escribe ni audita. */
export function armarLiberarRetencion(dependencias: DependenciasDeReservas) {
  return async function liberarRetencion(
    contexto: ContextoOperativo,
    entrada: Readonly<{ consultaId: string }>,
  ): Promise<R<SalidaDeLiberarRetencion>> {
    const { empresaId } = contexto;
    const { consultaId } = entrada;
    if (!ES_UUID.test(consultaId)) return err("IDENTIFICADOR_INVALIDO");
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeLiberarRetencion>> => {
        const previo = await prepararCaso(tx, contexto, dependencias.reglas, "consultas.atender");
        if (!previo.ok) return previo;
        const consulta = await tx.consultas.bloquear(empresaId, consultaId);
        if (consulta === null) return err("CONSULTA_NO_ENCONTRADA");
        const alcance = await exigirLaSucursal(tx, contexto, consulta.sucursalId);
        if (!alcance.ok) return alcance;
        const liberadas = await tx.consultas.liberarRetenciones(
          empresaId,
          consultaId,
          contexto.ahora,
        );
        if (liberadas === 0) return ok({ liberadas, yaEstaba: true });
        await dejarConstancia(tx, contexto, previo.valor.persona, {
          accion: "RETENCION_LIBERADA",
          entidad: "consulta",
          entidadId: consultaId,
          despues: { retencionesLiberadas: liberadas },
        });
        return ok({ liberadas, yaEstaba: false });
      },
    );
  };
}
