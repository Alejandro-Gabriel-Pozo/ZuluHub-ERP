import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { minutosDelDia, type HoraDelDia } from "../../../primitivas/tiempo/hora-del-dia";
import {
  inicioDelDiaEnArgentina,
  instanteIsoEnArgentina,
} from "../../../primitivas/tiempo/instante-en-argentina";
import { ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { tramoDelTurno, type PedidoDeTramo } from "../dominio/turnos";
import type { ProfesionalDeServicio } from "../persistencia/repositorio-de-servicios";
import type { DependenciasDeReservas, TxDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";

const UN_DIA = 86_400_000;

/** Quién puede recibir un turno: una sola regla para «cualquiera» y para la lista de libres. */

/** La agenda propia: la del profesional que es este usuario. */
export const esSuAgenda = (
  contexto: ContextoOperativo,
  recurso: Readonly<{ personaId: string | null }>,
): boolean => recurso.personaId !== null && recurso.personaId === contexto.personaId;

/**
 * QUIÉN VE Y TOCA QUÉ AGENDA, en un solo lugar (alta, cancelación, «no vino», mover y las lecturas): solo la propia, salvo con `agenda.ver_todas` (el rechazo dice que falta ese permiso).
 */
export async function exigirSuAgenda(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeReservas,
  recurso: Readonly<{ personaId: string | null }>,
): Promise<Resultado<null, ErrorDeReservas | ErrorDePersistencia>> {
  if (esSuAgenda(contexto, recurso)) return ok(null);
  const puede = await exigirAccion(dependencias.reglas, "agenda.ver_todas", () =>
    tx.autorizacion.delActor(contexto),
  );
  return puede.ok ? ok(null) : puede;
}

/**
 * Los que atienden el servicio, siguen, no están de baja ese día, no tienen nada en el tramo y están en una agenda que esta persona puede tocar. `sinPermiso`: había libres, pero todos en agendas ajenas.
 */
export async function candidatosDelServicio(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeReservas,
  servicioId: string,
  fecha: string,
  tramo: Readonly<{ inicio: Date; fin: Date }>,
): Promise<Readonly<{ candidatos: readonly ProfesionalDeServicio[]; sinPermiso: boolean }>> {
  const { empresaId } = contexto;
  const vigentes = (await tx.serviciosDeTurno.profesionales(empresaId, servicioId)).filter(
    (p) => p.activo && (p.inactivoDesde === null || p.inactivoDesde > fecha),
  );
  const ocupados = await tx.serviciosDeTurno.ocupados(
    empresaId,
    vigentes.map((p) => p.recursoId),
    tramo.inicio,
    tramo.fin,
    contexto.ahora,
  );
  const libres = vigentes.filter((p) => !ocupados.has(p.recursoId));
  const candidatos: ProfesionalDeServicio[] = [];
  for (const p of libres) {
    if ((await exigirSuAgenda(tx, contexto, dependencias, p)).ok) candidatos.push(p);
  }
  return { candidatos, sinPermiso: libres.length > 0 && candidatos.length === 0 };
}

/** Los candidatos para empezar ese servicio a esa hora (el tramo sale de su duración). */
export async function candidatosALaHora(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeReservas,
  servicio: Readonly<{ id: string; duracionMinutos: number }>,
  pedido: PedidoDeTramo & Readonly<{ fecha: string }>,
): Promise<Resultado<readonly ProfesionalDeServicio[], ErrorDeReservas>> {
  const tramo = tramoDelTurno(pedido, servicio.duracionMinutos, contexto.ahora);
  if (!tramo.ok) return tramo;
  const { candidatos } = await candidatosDelServicio(
    tx,
    contexto,
    dependencias,
    servicio.id,
    pedido.fecha,
    tramo.valor,
  );
  return ok(candidatos);
}

/**
 * La primera hora del día pedido, desde la pedida, en que alguien puede tomar ese servicio (`HH:MM`), o `null`. Alguien se libera recién cuando termina un turno: solo se prueban la hora pedida y los
 * finales de los turnos de ese día.
 */
export async function proximaHoraLibreDelDia(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeReservas,
  servicio: Readonly<{ id: string; sucursalId: string; duracionMinutos: number }>,
  pedido: Readonly<{ fecha: string; horaDesde: HoraDelDia; recursoId: string | null }>,
): Promise<Resultado<string | null, ErrorDeReservas>> {
  const primero = tramoDelTurno(pedido, servicio.duracionMinutos, contexto.ahora);
  if (!primero.ok && primero.error !== "FECHA_EN_EL_PASADO") return primero;
  const finDelDia = new Date(inicioDelDiaEnArgentina(pedido.fecha).getTime() + UN_DIA);
  const desde = new Date(
    inicioDelDiaEnArgentina(pedido.fecha).getTime() + minutosDelDia(pedido.horaDesde) * 60_000,
  );
  const dados = await tx.agendaDeTurnos.turnos(contexto.empresaId, {
    sucursalId: servicio.sucursalId,
    terminanDespuesDe: desde,
    empiezanAntesDe: finDelDia,
  });
  const inicios = [desde, ...dados.map((t) => t.fin).filter((f) => f < finDelDia)].sort(
    (a, b) => a.getTime() - b.getTime(),
  );
  for (const inicio of inicios) {
    const horaDesde = instanteIsoEnArgentina(inicio).slice(11, 16);
    const libres = await candidatosALaHora(tx, contexto, dependencias, servicio, {
      fecha: pedido.fecha,
      horaDesde,
    });
    if (!libres.ok) {
      if (libres.error === "FECHA_EN_EL_PASADO") continue;
      return libres;
    }
    if (libres.valor.some((p) => pedido.recursoId === null || p.recursoId === pedido.recursoId)) {
      return ok(horaDesde);
    }
  }
  return ok(null);
}
