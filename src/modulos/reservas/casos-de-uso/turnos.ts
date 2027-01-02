import type { ContextoOperativo } from "../../../contexto/contexto";
import { telefonoDesdeTexto } from "../../../primitivas/contacto/telefono";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { motivoDeCancelacionDesdeTexto } from "../../../primitivas/texto/motivo-de-cancelacion-de-estadia";
import { titularDeEstadiaDesdeTexto } from "../../../primitivas/texto/titular-de-estadia";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { enOrdenDeReparto } from "../dominio/servicios-de-turno";
import { tramoDelTurno } from "../dominio/turnos";
import type { RecursoDeAgenda, Turno } from "../persistencia/repositorio-de-turnos";
import { dejarConstancia, ES_UUID, exigirLaSucursal, prepararCaso } from "./comun";
import type { DependenciasDeReservas, TxDeReservas } from "./contrato";
import { candidatosDelServicio, exigirSuAgenda } from "./candidatos-de-turno";
import type { ErrorDeReservas } from "./errores";
import { liberarFranjasEnTx, ocuparFranjasEnTx } from "./franjas-en-tx";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeCrearTurno = Readonly<{
  /** Lo genera la pantalla por intento: es el id del turno y la clave de idempotencia del alta. */
  id: string;
  servicioId: string;
  /** El profesional elegido; sin dato, «cualquiera disponible». */
  recursoId?: string | undefined;
  fecha: string;
  horaDesde: string;
  cliente: string;
  telefono?: string | undefined;
}>;
export type SalidaDeCrearTurno = Readonly<{ turno: Turno; yaExistia: boolean }>;

/** Cuántas veces se vuelve a intentar «cualquiera» si alguien tomó al elegido en el medio. */
const INTENTOS_DE_REPARTO = 5;

/** El recurso de un profesional, de una sucursal del alcance y de una agenda que esta persona puede tocar. */
async function profesionalDeSuAlcance(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeReservas,
  recursoId: string,
): Promise<R<RecursoDeAgenda>> {
  const recurso = await tx.turnos.recurso(contexto.empresaId, recursoId);
  if (recurso === null || recurso.clase !== "PROFESIONAL") return err("RECURSO_NO_ENCONTRADO");
  const alcance = await exigirLaSucursal(tx, contexto, recurso.sucursalId);
  if (!alcance.ok) return alcance;
  const suya = await exigirSuAgenda(tx, contexto, dependencias, recurso);
  return suya.ok ? ok(recurso) : suya;
}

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
    const { empresaId } = contexto;
    const elegido =
      entrada.recursoId === undefined || entrada.recursoId === ""
        ? null
        : entrada.recursoId.toLowerCase();
    if (
      !ES_UUID.test(entrada.id) ||
      !ES_UUID.test(entrada.servicioId) ||
      (elegido !== null && !ES_UUID.test(elegido))
    ) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const cliente = titularDeEstadiaDesdeTexto(entrada.cliente);
    if (!cliente.ok) return err("TITULAR_INVALIDO");
    const telefono =
      entrada.telefono === undefined || entrada.telefono.trim() === ""
        ? null
        : telefonoDesdeTexto(entrada.telefono);
    if (telefono !== null && !telefono.ok) return err("CONTACTO_INVALIDO");
    const contacto = {
      cliente: cliente.valor,
      telefono: telefono === null ? null : telefono.valor,
    };

    const intento = async (tx: TxDeReservas): Promise<R<SalidaDeCrearTurno>> => {
      const previo = await prepararCaso(tx, contexto, dependencias.reglas, "turnos.crear");
      if (!previo.ok) return previo;
      const servicio = await tx.serviciosDeTurno.porId(empresaId, entrada.servicioId);
      if (servicio === null) return err("SERVICIO_NO_ENCONTRADO");
      const alcance = await exigirLaSucursal(tx, contexto, servicio.sucursalId);
      if (!alcance.ok) return alcance;

      const yaDado = async (): Promise<R<SalidaDeCrearTurno> | null> => {
        const t = await tx.turnos.porId(empresaId, entrada.id);
        if (t === null) return null;
        const recurso = await profesionalDeSuAlcance(tx, contexto, dependencias, t.recursoId);
        if (!recurso.ok) return recurso;
        // El fin no se compara: la duración del servicio pudo cambiar después. Con «cualquiera», tampoco el profesional.
        const pedido = tramoDelTurno(entrada, 1, new Date(0));
        const igual =
          t.servicioId === servicio.id &&
          (elegido === null || t.recursoId === elegido) &&
          pedido.ok &&
          t.inicio.getTime() === pedido.valor.inicio.getTime() &&
          t.cliente === contacto.cliente &&
          t.telefono === contacto.telefono;
        return igual ? ok({ turno: t, yaExistia: true }) : err("CLAVE_REUTILIZADA");
      };
      const repetido = await yaDado();
      if (repetido !== null) return repetido;

      if (!servicio.activo) return err("SERVICIO_DADO_DE_BAJA");
      const tramo = tramoDelTurno(entrada, servicio.duracionMinutos, contexto.ahora);
      if (!tramo.ok) return tramo;

      const profesional = await elegirProfesional(tx, contexto, dependencias, {
        servicioId: servicio.id,
        elegido,
        fecha: entrada.fecha,
        tramo: tramo.valor,
      });
      if (!profesional.ok) return profesional;
      const recursoId = profesional.valor;
      await tx.turnos.liberarVencidas(
        empresaId,
        recursoId,
        tramo.valor.inicio,
        tramo.valor.fin,
        contexto.ahora,
      );
      const escrito = await tx.turnos.insertar(empresaId, {
        id: entrada.id,
        sucursalId: servicio.sucursalId,
        servicioId: servicio.id,
        recursoId,
        ...contacto,
        ...tramo.valor,
        creadoPor: previo.valor.persona,
        dadoDeAltaEn: contexto.ahora,
      });
      // No escribió: otra alta con ese id ganó (se lee lo hecho) o el id es de otra empresa (no se ve).
      if (!escrito) return (await yaDado()) ?? err("CLAVE_REUTILIZADA");
      await ocuparFranjasEnTx(tx, empresaId, {
        dueno: { tipo: "TURNO", turnoId: entrada.id },
        franjas: [{ sucursalId: servicio.sucursalId, recursoId, ...tramo.valor }],
        ahora: contexto.ahora,
      });
      await tx.serviciosDeTurno.marcarAsignacion(empresaId, servicio.id, recursoId, {
        por: previo.valor.persona,
        en: contexto.ahora,
      });
      await dejarConstancia(tx, contexto, previo.valor.persona, {
        accion: "TURNO_CREADO",
        entidad: "turno",
        entidadId: entrada.id,
        despues: {
          sucursalId: servicio.sucursalId,
          servicioId: servicio.id,
          recursoId,
          cualquiera: elegido === null,
          inicio: tramo.valor.inicio.toISOString(),
          fin: tramo.valor.fin.toISOString(),
        },
      });
      const turno = await tx.turnos.porId(empresaId, entrada.id);
      if (turno === null) throw new Error("el turno recién cargado no se lee");
      return ok({ turno, yaExistia: false });
    };

    const ejecutar = async () =>
      traducirErrores(await dependencias.transacciones.ejecutar({ contexto }, intento), [
        "RECURSO_OCUPADO",
      ]);
    let resultado = await ejecutar();
    for (let i = 1; i < INTENTOS_DE_REPARTO && elegido === null; i++) {
      if (resultado.ok || resultado.error !== "RECURSO_OCUPADO") break;
      resultado = await ejecutar();
    }
    return resultado;
  };
}

/** El profesional del turno: el elegido (si atiende el servicio y no está de baja) o, con «cualquiera», el que toca entre los libres. */
async function elegirProfesional(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeReservas,
  pedido: Readonly<{
    servicioId: string;
    elegido: string | null;
    fecha: string;
    tramo: Readonly<{ inicio: Date; fin: Date }>;
  }>,
): Promise<R<string>> {
  const { servicioId, elegido, fecha, tramo } = pedido;
  if (elegido !== null) {
    const recurso = await profesionalDeSuAlcance(tx, contexto, dependencias, elegido);
    if (!recurso.ok) return recurso;
    const baja = recurso.valor.inactivoDesde;
    if (baja !== null && baja <= fecha) return err("RECURSO_DADO_DE_BAJA");
    const atiende = (await tx.serviciosDeTurno.profesionales(contexto.empresaId, servicioId)).some(
      (p) => p.recursoId === elegido && p.activo,
    );
    return atiende ? ok(elegido) : err("PROFESIONAL_NO_ATIENDE");
  }
  const { candidatos, sinPermiso } = await candidatosDelServicio(
    tx,
    contexto,
    dependencias,
    servicioId,
    fecha,
    tramo,
  );
  const primero = enOrdenDeReparto(candidatos)[0];
  if (primero !== undefined) return ok(primero.recursoId);
  return err(sinPermiso ? "SIN_PERMISO" : "SIN_PROFESIONAL_LIBRE");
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
        const cancelado = await tx.turnos.cancelar(empresaId, turno.id, {
          por: previo.valor.persona,
          en: contexto.ahora,
          motivo,
        });
        // Con el turno tomado FOR UPDATE nadie más lo canceló entre medio.
        if (cancelado === null) throw new Error("el turno no se pudo cancelar estando tomado");
        await liberarFranjasEnTx(
          tx,
          empresaId,
          { tipo: "TURNO", turnoId: turno.id },
          contexto.ahora,
        );
        await dejarConstancia(tx, contexto, previo.valor.persona, {
          accion: "TURNO_CANCELADO",
          entidad: "turno",
          entidadId: turno.id,
          antes: { estado: turno.estado },
          despues: { estado: cancelado.estado },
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
