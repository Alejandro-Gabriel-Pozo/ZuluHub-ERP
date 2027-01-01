import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { telefonoDesdeTexto } from "../../../primitivas/contacto/telefono";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { motivoDeCancelacionDesdeTexto } from "../../../primitivas/texto/motivo-de-cancelacion-de-estadia";
import { titularDeEstadiaDesdeTexto } from "../../../primitivas/texto/titular-de-estadia";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { tramoDelTurno } from "../dominio/turnos";
import type { RecursoDeAgenda, Turno } from "../persistencia/repositorio-de-turnos";
import { dejarConstancia, ES_UUID, exigirLaSucursal, hoyDelPedido, prepararCaso } from "./comun";
import type { DependenciasDeReservas, TxDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { liberarFranjasEnTx, ocuparFranjasEnTx } from "./franjas-en-tx";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeCrearTurno = Readonly<{
  /** Lo genera la pantalla por intento: es el id del turno y la clave de idempotencia del alta. */
  id: string;
  /** El profesional. */
  recursoId: string;
  fecha: string;
  horaDesde: string;
  fechaFin?: string | undefined;
  horaHasta: string;
  cliente: string;
  telefono?: string | undefined;
}>;
export type SalidaDeCrearTurno = Readonly<{ turno: Turno; yaExistia: boolean }>;

/** Solo la agenda propia, salvo con `agenda.ver_todas` (el rechazo dice que falta ese permiso). */
async function exigirSuAgenda(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeReservas,
  recurso: RecursoDeAgenda,
): Promise<R<null>> {
  if (recurso.personaId !== null && recurso.personaId === contexto.personaId) return ok(null);
  const puede = await exigirAccion(dependencias.reglas, "agenda.ver_todas", () =>
    tx.autorizacion.delActor(contexto),
  );
  return puede.ok ? ok(null) : puede;
}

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
 * Dar un turno (guard `turnos.crear`; la sucursal del profesional en el alcance; la agenda ajena exige además `agenda.ver_todas`). El turno y su ocupación entran juntos y con la constancia.
 * Concurrencia: la base no deja dos ocupaciones vigentes del mismo profesional que se superpongan; el segundo recibe `RECURSO_OCUPADO` y no se guarda nada (nunca se decide leyendo).
 * Repetición (`CLAVE_DE_IDEMPOTENCIA`): el mismo pedido devuelve el turno ya dado sin escribir; el mismo id con otro contenido es `CLAVE_REUTILIZADA`.
 */
export function armarCrearTurno(dependencias: DependenciasDeReservas) {
  return async function crearTurno(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearTurno,
  ): Promise<R<SalidaDeCrearTurno>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.id) || !ES_UUID.test(entrada.recursoId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const cliente = titularDeEstadiaDesdeTexto(entrada.cliente);
    if (!cliente.ok) return err("TITULAR_INVALIDO");
    const telefono =
      entrada.telefono === undefined || entrada.telefono.trim() === ""
        ? null
        : telefonoDesdeTexto(entrada.telefono);
    if (telefono !== null && !telefono.ok) return err("CONTACTO_INVALIDO");
    const tramo = tramoDelTurno(entrada, contexto.ahora);
    if (!tramo.ok) return tramo;
    const pedido = {
      recursoId: entrada.recursoId.toLowerCase(),
      cliente: cliente.valor,
      telefono: telefono === null ? null : telefono.valor,
      ...tramo.valor,
    };
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCrearTurno>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "turnos.crear");
          if (!previo.ok) return previo;
          const recurso = await profesionalDeSuAlcance(
            tx,
            contexto,
            dependencias,
            pedido.recursoId,
          );
          if (!recurso.ok) return recurso;
          const yaDado = async (): Promise<R<SalidaDeCrearTurno> | null> => {
            const t = await tx.turnos.porId(empresaId, entrada.id);
            if (t === null) return null;
            const igual =
              t.recursoId === pedido.recursoId &&
              t.inicio.getTime() === pedido.inicio.getTime() &&
              t.fin.getTime() === pedido.fin.getTime() &&
              t.cliente === pedido.cliente &&
              t.telefono === pedido.telefono;
            return igual ? ok({ turno: t, yaExistia: true }) : err("CLAVE_REUTILIZADA");
          };
          const repetido = await yaDado();
          if (repetido !== null) return repetido;
          const hoy = hoyDelPedido(contexto);
          if (!hoy.ok) return hoy;
          const baja = recurso.valor.inactivoDesde;
          if (baja !== null && baja <= entrada.fecha) return err("RECURSO_DADO_DE_BAJA");
          const escrito = await tx.turnos.insertar(empresaId, {
            id: entrada.id,
            sucursalId: recurso.valor.sucursalId,
            ...pedido,
            creadoPor: previo.valor.persona,
            dadoDeAltaEn: contexto.ahora,
          });
          // No escribió: otra alta con ese id ganó (se lee lo hecho) o el id es de otra empresa (no se ve).
          if (!escrito) return (await yaDado()) ?? err("CLAVE_REUTILIZADA");
          await ocuparFranjasEnTx(tx, empresaId, {
            dueno: { tipo: "TURNO", turnoId: entrada.id },
            franjas: [
              {
                sucursalId: recurso.valor.sucursalId,
                recursoId: pedido.recursoId,
                inicio: pedido.inicio,
                fin: pedido.fin,
              },
            ],
            ahora: contexto.ahora,
          });
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "TURNO_CREADO",
            entidad: "turno",
            entidadId: entrada.id,
            despues: {
              sucursalId: recurso.valor.sucursalId,
              recursoId: pedido.recursoId,
              inicio: pedido.inicio.toISOString(),
              fin: pedido.fin.toISOString(),
            },
          });
          const turno = await tx.turnos.porId(empresaId, entrada.id);
          if (turno === null) throw new Error("el turno recién cargado no se lee");
          return ok({ turno, yaExistia: false });
        },
      ),
      ["RECURSO_OCUPADO"],
    );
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
