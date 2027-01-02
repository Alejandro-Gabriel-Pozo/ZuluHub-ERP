import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import { horaDelDiaDesdeTexto } from "../../../primitivas/tiempo/hora-del-dia";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  inicioDelDiaEnArgentina,
  instanteIsoEnArgentina,
} from "../../../primitivas/tiempo/instante-en-argentina";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type {
  ProfesionalDeLaLista,
  ServicioDeLaLista,
  TurnoDeLaAgenda,
} from "../persistencia/repositorio-de-agenda";
import { proximaHoraLibreDelDia } from "../casos-de-uso/candidatos-de-turno";
import { ES_UUID, exigirLaSucursal, prepararCaso } from "../casos-de-uso/comun";
import type { DependenciasDeReservas, TxDeReservas } from "../casos-de-uso/contrato";
import type { ErrorDeReservas } from "../casos-de-uso/errores";
import { turnosPendientes } from "../casos-de-uso/turnos-pendientes";
import { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS as D } from "./declaraciones";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeLaSucursal = Readonly<{ sucursalId: string }>;
export type EntradaDeLaAgenda = Readonly<{ sucursalId: string; fecha: string }>;
export type AgendaDelDia = Readonly<{
  turnos: readonly TurnoDeLaAgenda[];
  /** Con `false` solo se ve la agenda propia. */
  veTodas: boolean;
  /** ¿Este usuario es un profesional de la sucursal? Sin serlo y sin ver todas, la agenda vacía no dice «no hay turnos». */
  esProfesional: boolean;
}>;
export type EntradaDeTurnosPendientes = Readonly<{
  recursoId?: string | undefined;
  servicioId?: string | undefined;
  /** La fecha de baja que se está por guardar. */
  bajaDesde?: string | undefined;
}>;
export type EntradaDeProximaHoraLibre = Readonly<{
  servicioId: string;
  fecha: string;
  horaDesde: string;
  recursoId?: string | undefined;
}>;

/** Un usuario de la empresa: el id y el nombre para mostrar (`null` si no tiene). Ni correo ni rol. */
export type UsuarioParaProfesional = Readonly<{ personaId: string; nombre: string | null }>;

const UN_DIA = 86_400_000;

async function veTodasLasAgendas(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeReservas,
): Promise<boolean> {
  const puede = await exigirAccion(dependencias.reglas, "agenda.ver_todas", () =>
    tx.autorizacion.delActor(contexto),
  );
  return puede.ok;
}

/** Las lecturas de las pantallas de Turnos. Solo leen; todas filtran por la empresa del contexto y por una sucursal del alcance. */
export function crearConsultasDeTurnos(dependencias: DependenciasDeReservas) {
  /** El guard de la consulta, que la empresa opere y la sucursal en el alcance. */
  const enLaSucursal = <S>(
    contexto: ContextoOperativo,
    accion: (typeof D)["agendaDelDia" | "profesionalesDeLaSucursal"]["accion"],
    sucursalId: string,
    trabajo: (tx: TxDeReservas) => Promise<R<S>>,
  ): Promise<R<S>> =>
    dependencias.transacciones.ejecutar(
      { contexto, soloLectura: true },
      async (tx): Promise<R<S>> => {
        const previo = await prepararCaso(tx, contexto, dependencias.reglas, accion);
        if (!previo.ok) return previo;
        const alcance = await exigirLaSucursal(tx, contexto, sucursalId);
        return alcance.ok ? trabajo(tx) : alcance;
      },
    );

  return {
    agendaDelDia: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeLaAgenda,
    ): Promise<R<AgendaDelDia>> => {
      if (!ES_UUID.test(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO");
      const fecha = fechaCivilDesdeTexto(entrada.fecha);
      if (!fecha.ok) return err("FECHA_INVALIDA");
      return enLaSucursal(contexto, D.agendaDelDia.accion, entrada.sucursalId, async (tx) => {
        const desde = inicioDelDiaEnArgentina(fecha.valor);
        const turnos = await tx.agendaDeTurnos.turnos(contexto.empresaId, {
          sucursalId: entrada.sucursalId,
          terminanDespuesDe: desde,
          empiezanAntesDe: new Date(desde.getTime() + UN_DIA),
          conAusentes: true,
        });
        const veTodas = await veTodasLasAgendas(tx, contexto, dependencias);
        const esProfesional = (
          await tx.agendaDeTurnos.profesionales(contexto.empresaId, entrada.sucursalId)
        ).some((p) => p.personaId !== null && p.personaId === contexto.personaId);
        return ok({
          turnos: veTodas ? turnos : turnos.filter((t) => t.personaId === contexto.personaId),
          veTodas,
          esProfesional,
        });
      });
    },
    serviciosDeLaSucursal: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeLaSucursal,
    ): Promise<R<readonly ServicioDeLaLista[]>> => {
      if (!ES_UUID.test(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO");
      return enLaSucursal(
        contexto,
        D.serviciosDeLaSucursal.accion,
        entrada.sucursalId,
        async (tx) => ok(await tx.agendaDeTurnos.servicios(contexto.empresaId, entrada.sucursalId)),
      );
    },
    profesionalesDeLaSucursal: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeLaSucursal,
    ): Promise<R<readonly ProfesionalDeLaLista[]>> => {
      if (!ES_UUID.test(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO");
      return enLaSucursal(
        contexto,
        D.profesionalesDeLaSucursal.accion,
        entrada.sucursalId,
        async (tx) =>
          ok(await tx.agendaDeTurnos.profesionales(contexto.empresaId, entrada.sucursalId)),
      );
    },
    /** Los miembros VIGENTES de la empresa del contexto, para vincular uno a un profesional. */
    usuariosParaProfesional: async (
      contexto: ContextoOperativo,
    ): Promise<R<readonly UsuarioParaProfesional[]>> =>
      dependencias.transacciones.ejecutar(
        { contexto, soloLectura: true },
        async (tx): Promise<R<readonly UsuarioParaProfesional[]>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            D.usuariosParaProfesional.accion,
          );
          if (!previo.ok) return previo;
          const miembros = await tx.membresias.listarConEmail(contexto.empresaId);
          return ok(
            miembros
              .filter(({ membresia }) => membresia.activo)
              .map(({ membresia, nombreParaMostrar }) => ({
                personaId: membresia.personaId,
                nombre: nombreParaMostrar,
              }))
              .sort(
                (a, b) =>
                  (a.nombre ?? "").localeCompare(b.nombre ?? "", "es") ||
                  a.personaId.localeCompare(b.personaId),
              ),
          );
        },
      ),
    /**
     * Los turnos que siguen en pie de un profesional o de un servicio, para llamar a esos clientes. Pide configurar los turnos y además ver todas las agendas (son turnos de otros, con teléfono).
     */
    turnosPendientes: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeTurnosPendientes,
    ): Promise<R<readonly TurnoDeLaAgenda[]>> => {
      const ids = [entrada.recursoId, entrada.servicioId].filter((i) => i !== undefined);
      if (ids.length !== 1 || !ids.every((i) => ES_UUID.test(i))) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      let baja: string | null = null;
      if (entrada.bajaDesde !== undefined && entrada.bajaDesde !== "") {
        const leida = fechaCivilDesdeTexto(entrada.bajaDesde);
        if (!leida.ok) return err("FECHA_INVALIDA");
        baja = leida.valor;
      }
      return dependencias.transacciones.ejecutar(
        { contexto, soloLectura: true },
        async (tx): Promise<R<readonly TurnoDeLaAgenda[]>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            D.turnosPendientes.accion,
          );
          if (!previo.ok) return previo;
          const todas = await exigirAccion(dependencias.reglas, "agenda.ver_todas", () =>
            tx.autorizacion.delActor(contexto),
          );
          if (!todas.ok) return todas;
          const turnos = await turnosPendientes(
            tx,
            contexto.empresaId,
            { recursoId: entrada.recursoId, servicioId: entrada.servicioId },
            contexto.ahora,
            baja,
          );
          // Un turno de una sucursal fuera del alcance no se muestra.
          const visibles: TurnoDeLaAgenda[] = [];
          for (const t of turnos) {
            if ((await exigirLaSucursal(tx, contexto, t.sucursalId)).ok) visibles.push(t);
          }
          return ok(visibles);
        },
      );
    },
    proximaHoraLibre: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeProximaHoraLibre,
    ): Promise<R<string | null>> => {
      const recursoId =
        entrada.recursoId === undefined || entrada.recursoId === "" ? null : entrada.recursoId;
      if (!ES_UUID.test(entrada.servicioId) || (recursoId !== null && !ES_UUID.test(recursoId))) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      const fecha = fechaCivilDesdeTexto(entrada.fecha);
      if (!fecha.ok) return err("FECHA_INVALIDA");
      const hora = horaDelDiaDesdeTexto(entrada.horaDesde);
      if (!hora.ok) return err("HORA_INVALIDA");
      return dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<string | null>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "turnos.crear");
          if (!previo.ok) return previo;
          const servicio = await tx.serviciosDeTurno.porId(contexto.empresaId, entrada.servicioId);
          if (servicio === null) return err("SERVICIO_NO_ENCONTRADO");
          const alcance = await exigirLaSucursal(tx, contexto, servicio.sucursalId);
          if (!alcance.ok) return alcance;
          if (!servicio.activo) return ok(null);
          return proximaHoraLibreDelDia(tx, contexto, dependencias, servicio, {
            fecha: fecha.valor,
            horaDesde: hora.valor,
            recursoId,
          });
        },
      );
    },
  };
}
