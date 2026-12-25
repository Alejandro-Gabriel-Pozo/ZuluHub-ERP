import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { importeInverso } from "../dominio/precio-pactado";
import { dejarConstancia } from "./comun";
import type { TxDeReservas } from "./contrato";
import { abrirEnTx } from "./cuenta";
import { bloquearCuentaYEstadia } from "./cuenta-en-tx";

/**
 * Los consumos del bar en la cuenta de la estadía (DEC-RES-101), DENTRO de la transacción de quien vende: acá no hay guard (lo exige quien vende, con `estadias.cargar_consumo`);
 * sí el alcance de sucursal, el estado de la estadía y la constancia. Orden de bloqueo: la cuenta y después la estadía, como el resto de la cuenta.
 */

/** Las piezas de la transacción de Reservas que usan los consumos. */
export type TxDeConsumo = Pick<
  TxDeReservas,
  "estadias" | "cuentasDeEstadia" | "partes" | "auditoria" | "autorizacion"
>;

export type ErrorDelConsumo =
  | "ESTADIA_NO_ENCONTRADA"
  | "ESTADIA_NO_EN_CASA"
  /** Apagado por recepción, o la cuenta no puede ser del huésped (sin ficha, agencia o empresa, alta rápida u otro responsable): mismo motivo (dueño, 25/12/2026). */
  | "ESTADIA_SIN_CONSUMOS"
  | "CUENTA_CERRADA"
  | "CARGO_A_HABITACION_RECHAZADO";

type R<S> = Resultado<S, ErrorDelConsumo | ErrorDePersistencia>;

/** Por qué no se le puede cargar a una habitación. */
export type MotivoSinConsumos =
  /** Recepción apagó el «sí o no». */
  | "APAGADO"
  /** La habitación no tiene cliente vinculado. */
  | "SIN_CLIENTE"
  /** El cliente es un alta rápida (sin documento): la base no deja que sea responsable de una cuenta (0214) y ese dato no cambia después. */
  | "ALTA_RAPIDA"
  /** Agencia o empresa, ficha que no está activa, o la cuenta tiene otro responsable. */
  | "NO_ES_DEL_HUESPED";

/**
 * La regla de a quién se le puede cargar (dueño, 25/12/2026): solo a la cuenta del huésped, una persona con ficha (no una agencia o empresa ni un alta rápida) y sin otro responsable.
 * Una persona que paga por otra y figura como cliente de la estadía se toma como huésped (SUPUESTO, DEC-RES-111). Es la ÚNICA fuente: la usan la carga, la lista del cobro y la ficha de la reserva.
 */
export function motivoSinConsumos(
  permite: boolean,
  huesped: Readonly<{ id: string; naturaleza: string; esAtajo: boolean; estado: string }> | null,
  cuenta: Readonly<{ responsableParteId: string }> | null,
): MotivoSinConsumos | null {
  if (!permite) return "APAGADO";
  if (huesped === null) return "SIN_CLIENTE";
  if (huesped.naturaleza !== "HUMANA" || huesped.estado !== "ACTIVA") return "NO_ES_DEL_HUESPED";
  if (huesped.esAtajo) return "ALTA_RAPIDA";
  return cuenta === null || cuenta.responsableParteId === huesped.id ? null : "NO_ES_DEL_HUESPED";
}

/** Toma la cuenta y la estadía y comprueba que se pueda cargar; si no hay cuenta, la abre con el cliente de la estadía. */
export async function prepararConsumoEnTx(
  tx: TxDeConsumo,
  contexto: ContextoOperativo,
  persona: PersonaId,
  dato: Readonly<{ estadiaId: string; sucursalId: string }>,
): Promise<R<Readonly<{ cuentaId: string }>>> {
  const completo = tx as TxDeReservas;
  const tomadas = await bloquearCuentaYEstadia(completo, contexto, dato.estadiaId);
  if (!tomadas.ok) return err("ESTADIA_NO_ENCONTRADA");
  const { estadia, cuenta } = tomadas.valor;
  if (estadia.sucursalId !== dato.sucursalId) return err("ESTADIA_NO_ENCONTRADA");
  if (estadia.estado !== "EN_CASA") return err("ESTADIA_NO_EN_CASA");
  const permite = await tx.cuentasDeEstadia.permiteConsumos(contexto.empresaId, estadia.id);
  const huesped =
    estadia.parteId === null ? null : await tx.partes.obtener(contexto.empresaId, estadia.parteId);
  if (huesped === null || motivoSinConsumos(permite === true, huesped, cuenta) !== null) {
    return err("ESTADIA_SIN_CONSUMOS");
  }
  if (cuenta !== null) {
    return cuenta.estado === "ABIERTO" ? ok({ cuentaId: cuenta.id }) : err("CUENTA_CERRADA");
  }
  const abierta = await abrirEnTx(completo, contexto, persona, estadia, huesped.id);
  return abierta.ok ? ok({ cuentaId: abierta.valor.id }) : err("CARGO_A_HABITACION_RECHAZADO");
}

/** El cargo del ticket, por su total (la base exige que coincida). */
export async function cargarConsumoEnTx(
  tx: TxDeConsumo,
  contexto: ContextoOperativo,
  persona: PersonaId,
  dato: Readonly<{
    estadiaId: string;
    sucursalId: string;
    cuentaId: string;
    ticketId: string;
    /** Texto decimal en pesos: el total del ticket. */
    total: string;
  }>,
): Promise<R<null>> {
  const cargoId = await tx.cuentasDeEstadia.insertarCargo(contexto.empresaId, {
    sucursalId: dato.sucursalId,
    cuentaId: dato.cuentaId,
    estadiaId: dato.estadiaId,
    renglonId: null,
    productoId: null,
    ticketId: dato.ticketId,
    origen: "CONSUMO",
    importe: dato.total,
    cargadoPor: persona,
    cargadoEn: contexto.ahora,
    anulaCargoId: null,
  });
  await dejarConstancia(tx as TxDeReservas, contexto, persona, {
    accion: "CONSUMO_CARGADO_A_LA_HABITACION",
    entidad: "folio",
    entidadId: dato.cuentaId,
    despues: {
      estadiaId: dato.estadiaId,
      ticketId: dato.ticketId,
      cargoId,
      importe: dato.total,
    },
  });
  return ok(null);
}

/** El inverso del cargo de un ticket que se anula; solo con el huésped todavía en la casa. */
export async function anularConsumoEnTx(
  tx: TxDeConsumo,
  contexto: ContextoOperativo,
  persona: PersonaId,
  dato: Readonly<{ estadiaId: string; ticketId: string }>,
): Promise<R<null>> {
  const tomadas = await bloquearCuentaYEstadia(tx as TxDeReservas, contexto, dato.estadiaId);
  if (!tomadas.ok) return err("ESTADIA_NO_ENCONTRADA");
  if (tomadas.valor.estadia.estado !== "EN_CASA") return err("ESTADIA_NO_EN_CASA");
  const cargo = await tx.cuentasDeEstadia.cargoVivoDeTicket(contexto.empresaId, dato.ticketId);
  // Un ticket cargado y vigente tiene su cargo (lo impone la base); si no está, es un estado imposible y no se confirma nada.
  if (cargo === null) throw new Error("un ticket cargado a una habitación no tiene cargo vivo");
  const inverso = await tx.cuentasDeEstadia.insertarCargo(contexto.empresaId, {
    sucursalId: tomadas.valor.estadia.sucursalId,
    cuentaId: cargo.cuentaId,
    estadiaId: cargo.estadiaId,
    renglonId: null,
    productoId: null,
    ticketId: dato.ticketId,
    origen: "CONSUMO",
    importe: importeInverso(cargo.importe),
    cargadoPor: persona,
    cargadoEn: contexto.ahora,
    anulaCargoId: cargo.id,
  });
  if (!(await tx.cuentasDeEstadia.marcarAnulado(contexto.empresaId, cargo.id, inverso))) {
    return err("CARGO_A_HABITACION_RECHAZADO");
  }
  await dejarConstancia(tx as TxDeReservas, contexto, persona, {
    accion: "CONSUMO_DE_LA_HABITACION_ANULADO",
    entidad: "folio",
    entidadId: cargo.cuentaId,
    despues: { estadiaId: cargo.estadiaId, ticketId: dato.ticketId, cargoId: inverso },
  });
  return ok(null);
}

/** La habitación y el titular de una estadía, para el papel del ticket cargado a ella (lectura). */
export async function habitacionDeLaEstadiaEnTx(
  tx: Pick<TxDeReservas, "estadias">,
  contexto: ContextoOperativo,
  estadiaId: string,
): Promise<Readonly<{ habitacion: string; titular: string }> | null> {
  const e = await tx.estadias.deLaListaPorId(contexto.empresaId, estadiaId);
  return e === null ? null : { habitacion: e.habitacion, titular: e.titular };
}
