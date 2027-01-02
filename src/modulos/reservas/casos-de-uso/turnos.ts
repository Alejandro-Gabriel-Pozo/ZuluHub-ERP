import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { motivoDeCancelacionDesdeTexto } from "../../../primitivas/texto/motivo-de-cancelacion-de-estadia";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { Turno } from "../persistencia/repositorio-de-turnos";
import { dejarConstancia, ES_UUID, prepararCaso } from "./comun";
import type { DependenciasDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { liberarFranjasEnTx } from "./franjas-en-tx";
import {
  cancelarTurnoEnTx,
  conReparto,
  darTurnoEnTx,
  leerPedidoDeTurno,
  profesionalDeSuAlcance,
  type EntradaDeCrearTurno,
  type SalidaDeCrearTurno,
} from "./turno-en-tx";

export type { EntradaDeCrearTurno, SalidaDeCrearTurno };

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

/**
 * Dar un turno (guard `turnos.crear`; la sucursal del servicio en el alcance; la agenda ajena exige además `agenda.ver_todas`). El fin es el inicio más la duración del servicio. El turno, su ocupación,
 * el reparto y la constancia entran juntos.
 * «Cualquiera» (DEC-RES-213): entre quienes atienden el servicio y están libres (y cuya agenda esta persona puede tocar), el que hace más que no recibe un turno. Sin nadie, `SIN_PROFESIONAL_LIBRE`.
 * Concurrencia: la base no deja dos ocupaciones vigentes que se superpongan; con profesional elegido el segundo recibe `RECURSO_OCUPADO`, y con «cualquiera» se vuelve a elegir sobre lo ya guardado.
 * Repetición (`CLAVE_DE_IDEMPOTENCIA`): el mismo pedido devuelve el turno ya dado sin escribir ni mover el reparto; el mismo id con otro contenido es `CLAVE_REUTILIZADA`.
 */
export function armarCrearTurno(dependencias: DependenciasDeReservas) {
  return async function crearTurno(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearTurno,
  ): Promise<R<SalidaDeCrearTurno>> {
    const pedido = leerPedidoDeTurno(entrada);
    if (!pedido.ok) return pedido;
    return conReparto(dependencias, contexto, pedido.valor.elegido, async (tx) => {
      const previo = await prepararCaso(tx, contexto, dependencias.reglas, "turnos.crear");
      if (!previo.ok) return previo;
      return darTurnoEnTx(tx, contexto, dependencias, previo.valor.persona, pedido.valor);
    });
  };
}

export type EntradaDeCancelarTurno = Readonly<{ turnoId: string; motivo?: string | undefined }>;
export type SalidaDeCancelarTurno = Readonly<{ turno: Turno; yaEstaba: boolean }>;

/**
 * Cancelar un turno (guard `turnos.cancelar`; mismas reglas de sucursal y agenda): libera su tramo en la misma transacción. Repetición (`YA_ESTABA`): cancelar uno cancelado no escribe ni audita.
 */
export function armarCancelarTurno(dependencias: DependenciasDeReservas) {
  return async function cancelarTurno(
    contexto: ContextoOperativo,
    entrada: EntradaDeCancelarTurno,
  ): Promise<R<SalidaDeCancelarTurno>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.turnoId)) return err("IDENTIFICADOR_INVALIDO");
    let motivo: string | null = null;
    if (entrada.motivo !== undefined && entrada.motivo.trim() !== "") {
      const leido = motivoDeCancelacionDesdeTexto(entrada.motivo);
      if (!leido.ok) return err("MOTIVO_INVALIDO");
      motivo = leido.valor;
    }
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeCancelarTurno>> => {
        const previo = await prepararCaso(tx, contexto, dependencias.reglas, "turnos.cancelar");
        if (!previo.ok) return previo;
        const turno = await tx.turnos.bloquear(empresaId, entrada.turnoId);
        if (turno === null) return err("TURNO_NO_ENCONTRADO");
        const recurso = await profesionalDeSuAlcance(tx, contexto, dependencias, turno.recursoId);
        if (!recurso.ok) return recurso;
        if (turno.estado === "CANCELADO") return ok({ turno, yaEstaba: true });
        if (turno.estado === "AUSENTE") return err("TURNO_MARCADO_AUSENTE");
        const cancelado = await cancelarTurnoEnTx(tx, contexto, previo.valor.persona, turno, {
          motivo,
        });
        return ok({ turno: cancelado, yaEstaba: false });
      },
    );
  };
}

export type EntradaDeMarcarTurnoAusente = Readonly<{ turnoId: string }>;

/**
 * «No vino» (guard `turnos.cancelar`, SUPUESTO (DEC-RES-219); mismas reglas de sucursal y agenda): libera la franja en la misma transacción. No cobra ni toca la seña. Desde la hora de inicio.
 * Concurrencia: el turno se toma `FOR UPDATE`; contra una cancelación gana uno y el otro se entera (`TURNO_CANCELADO` o `TURNO_MARCADO_AUSENTE`). Repetición (`YA_ESTABA`): no escribe ni audita.
 */
export function armarMarcarTurnoAusente(dependencias: DependenciasDeReservas) {
  return async function marcarTurnoAusente(
    contexto: ContextoOperativo,
    entrada: EntradaDeMarcarTurnoAusente,
  ): Promise<R<SalidaDeCancelarTurno>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.turnoId)) return err("IDENTIFICADOR_INVALIDO");
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeCancelarTurno>> => {
        const previo = await prepararCaso(tx, contexto, dependencias.reglas, "turnos.cancelar");
        if (!previo.ok) return previo;
        const turno = await tx.turnos.bloquear(empresaId, entrada.turnoId);
        if (turno === null) return err("TURNO_NO_ENCONTRADO");
        const recurso = await profesionalDeSuAlcance(tx, contexto, dependencias, turno.recursoId);
        if (!recurso.ok) return recurso;
        if (turno.estado === "AUSENTE") return ok({ turno, yaEstaba: true });
        if (turno.estado === "CANCELADO") return err("TURNO_CANCELADO");
        if (contexto.ahora.getTime() < turno.inicio.getTime()) return err("TURNO_NO_EMPEZO");
        const ausente = await tx.turnos.ausentar(empresaId, turno.id, {
          por: previo.valor.persona,
          en: contexto.ahora,
        });
        if (ausente === null) throw new Error("el turno no se pudo marcar estando tomado");
        await liberarFranjasEnTx(
          tx,
          empresaId,
          { tipo: "TURNO", turnoId: turno.id },
          contexto.ahora,
          "TURNO_AUSENTE",
        );
        await dejarConstancia(tx, contexto, previo.valor.persona, {
          accion: "TURNO_AUSENTE",
          entidad: "turno",
          entidadId: turno.id,
          antes: { estado: turno.estado },
          despues: { estado: ausente.estado },
        });
        return ok({ turno: ausente, yaEstaba: false });
      },
    );
  };
}
