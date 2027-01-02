import type { ContextoOperativo } from "../../../contexto/contexto";
import { telefonoDesdeTexto } from "../../../primitivas/contacto/telefono";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { titularDeEstadiaDesdeTexto } from "../../../primitivas/texto/titular-de-estadia";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { enOrdenDeReparto } from "../dominio/servicios-de-turno";
import { tramoDelTurno } from "../dominio/turnos";
import type { RecursoDeAgenda, Turno } from "../persistencia/repositorio-de-turnos";
import { dejarConstancia, ES_UUID, exigirLaSucursal } from "./comun";
import type { DependenciasDeReservas, TxDeReservas } from "./contrato";
import { candidatosDelServicio, exigirSuAgenda } from "./candidatos-de-turno";
import type { ErrorDeReservas } from "./errores";
import { liberarFranjasEnTx, ocuparFranjasEnTx } from "./franjas-en-tx";
import { traducirErrores } from "./traducir";

/** Lo que comparten dar, cancelar y mover un turno: cada paso corre DENTRO de la transacción de quien llama. */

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

export type PedidoDeTurno = Omit<EntradaDeCrearTurno, "cliente" | "telefono"> &
  Readonly<{ elegido: string | null; cliente: string; telefono: string | null }>;

/** Cuántas veces se vuelve a intentar «cualquiera» si alguien tomó al elegido en el medio. */
const INTENTOS_DE_REPARTO = 5;

/** Lo que se PERMITE en un turno nuevo, antes de abrir la transacción. */
export function leerPedidoDeTurno(
  entrada: EntradaDeCrearTurno,
): Resultado<PedidoDeTurno, ErrorDeReservas> {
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
  return ok({
    ...entrada,
    elegido,
    cliente: cliente.valor,
    telefono: telefono === null ? null : telefono.valor,
  });
}

/** El turno que ese pedido ya dio (la repetición), `CLAVE_REUTILIZADA` si el id es de otro contenido, o `null` si todavía no existe. */
export async function turnoYaDado(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeReservas,
  pedido: PedidoDeTurno,
): Promise<R<SalidaDeCrearTurno> | null> {
  const t = await tx.turnos.porId(contexto.empresaId, pedido.id);
  if (t === null) return null;
  const recurso = await profesionalDeSuAlcance(tx, contexto, dependencias, t.recursoId);
  if (!recurso.ok) return recurso;
  // El fin no se compara: la duración del servicio pudo cambiar después. Con «cualquiera», tampoco el profesional.
  const tramo = tramoDelTurno(pedido, 1, new Date(0));
  const igual =
    t.servicioId === pedido.servicioId.toLowerCase() &&
    (pedido.elegido === null || t.recursoId === pedido.elegido) &&
    tramo.ok &&
    t.inicio.getTime() === tramo.valor.inicio.getTime() &&
    t.cliente === pedido.cliente &&
    t.telefono === pedido.telefono;
  return igual ? ok({ turno: t, yaExistia: true }) : err("CLAVE_REUTILIZADA");
}

/** El turno, su ocupación, el reparto y la constancia. La sucursal del servicio tiene que estar en el alcance. */
export async function darTurnoEnTx(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeReservas,
  persona: PersonaId,
  pedido: PedidoDeTurno,
  movidoDe?: string,
): Promise<R<SalidaDeCrearTurno>> {
  const { empresaId } = contexto;
  const servicio = await tx.serviciosDeTurno.porId(empresaId, pedido.servicioId);
  if (servicio === null) return err("SERVICIO_NO_ENCONTRADO");
  const alcance = await exigirLaSucursal(tx, contexto, servicio.sucursalId);
  if (!alcance.ok) return alcance;
  const repetido = await turnoYaDado(tx, contexto, dependencias, pedido);
  if (repetido !== null) return repetido;

  if (!servicio.activo) return err("SERVICIO_DADO_DE_BAJA");
  const tramo = tramoDelTurno(pedido, servicio.duracionMinutos, contexto.ahora);
  if (!tramo.ok) return tramo;

  const profesional = await elegirProfesional(tx, contexto, dependencias, {
    servicioId: servicio.id,
    elegido: pedido.elegido,
    fecha: pedido.fecha,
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
    id: pedido.id,
    sucursalId: servicio.sucursalId,
    servicioId: servicio.id,
    recursoId,
    cliente: pedido.cliente,
    telefono: pedido.telefono,
    ...tramo.valor,
    creadoPor: persona,
    dadoDeAltaEn: contexto.ahora,
  });
  // No escribió: otra alta con ese id ganó (se lee lo hecho) o el id es de otra empresa (no se ve).
  if (!escrito) {
    return (await turnoYaDado(tx, contexto, dependencias, pedido)) ?? err("CLAVE_REUTILIZADA");
  }
  await ocuparFranjasEnTx(tx, empresaId, {
    dueno: { tipo: "TURNO", turnoId: pedido.id },
    franjas: [{ sucursalId: servicio.sucursalId, recursoId, ...tramo.valor }],
    ahora: contexto.ahora,
  });
  await tx.serviciosDeTurno.marcarAsignacion(empresaId, servicio.id, recursoId, {
    por: persona,
    en: contexto.ahora,
  });
  await dejarConstancia(tx, contexto, persona, {
    accion: "TURNO_CREADO",
    entidad: "turno",
    entidadId: pedido.id,
    despues: {
      sucursalId: servicio.sucursalId,
      servicioId: servicio.id,
      recursoId,
      cualquiera: pedido.elegido === null,
      inicio: tramo.valor.inicio.toISOString(),
      fin: tramo.valor.fin.toISOString(),
      ...(movidoDe === undefined ? {} : { movidoDe }),
    },
  });
  const turno = await tx.turnos.porId(empresaId, pedido.id);
  if (turno === null) throw new Error("el turno recién cargado no se lee");
  return ok({ turno, yaExistia: false });
}

/** Cancela un turno RESERVADO que quien llama ya tomó `FOR UPDATE`, y libera su tramo. */
export async function cancelarTurnoEnTx(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  persona: PersonaId,
  turno: Turno,
  datos: Readonly<{ motivo: string | null; movidoA?: string }>,
): Promise<Turno> {
  const { empresaId } = contexto;
  const cancelado = await tx.turnos.cancelar(empresaId, turno.id, {
    por: persona,
    en: contexto.ahora,
    motivo: datos.motivo,
  });
  // Con el turno tomado FOR UPDATE nadie más lo canceló entre medio.
  if (cancelado === null) throw new Error("el turno no se pudo cancelar estando tomado");
  await liberarFranjasEnTx(tx, empresaId, { tipo: "TURNO", turnoId: turno.id }, contexto.ahora);
  await dejarConstancia(tx, contexto, persona, {
    accion: "TURNO_CANCELADO",
    entidad: "turno",
    entidadId: turno.id,
    antes: { estado: turno.estado },
    despues: {
      estado: cancelado.estado,
      ...(datos.movidoA === undefined ? {} : { movidoA: datos.movidoA }),
    },
  });
  return cancelado;
}

/** Corre el trabajo que da un turno: con «cualquiera», si otro tomó al elegido en el medio se vuelve a elegir sobre lo ya guardado. */
export async function conReparto<S>(
  dependencias: DependenciasDeReservas,
  contexto: ContextoOperativo,
  elegido: string | null,
  trabajo: (tx: TxDeReservas) => Promise<R<S>>,
): Promise<R<S>> {
  const ejecutar = async () =>
    traducirErrores(await dependencias.transacciones.ejecutar({ contexto }, trabajo), [
      "RECURSO_OCUPADO",
    ]);
  let resultado = await ejecutar();
  for (let i = 1; i < INTENTOS_DE_REPARTO && elegido === null; i++) {
    if (resultado.ok || resultado.error !== "RECURSO_OCUPADO") break;
    resultado = await ejecutar();
  }
  return resultado;
}

/** El recurso de un profesional, de una sucursal del alcance y de una agenda que esta persona puede tocar. */
export async function profesionalDeSuAlcance(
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
