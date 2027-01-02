import type { ContextoOperativo } from "../../../contexto/contexto";
import { telefonoDesdeTexto } from "../../../primitivas/contacto/telefono";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { titularDeEstadiaDesdeTexto } from "../../../primitivas/texto/titular-de-estadia";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { comensalesDeCuenta, excedeLasSillas, type Mesa } from "../../salon/publico";
import { cuentaPorId } from "../../ventas/publico";
import { inicioDeLaReserva, type AvisoDeReservaDeMesa } from "../dominio/reservas-de-mesa";
import type { ReservaDeMesa } from "../persistencia/repositorio-de-reservas-de-mesa";
import { ES_UUID, exigirLaSucursal } from "./comun";
import type { TxDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { liberarFranjasEnTx, ocuparFranjasEnTx } from "./franjas-en-tx";

/** Lo que comparten los casos de uso de la reserva de mesa: leer la entrada, la mesa en alcance, los avisos, la constancia y la ocupación. */

export type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeDatosDeReservaDeMesa = Readonly<{
  mesaId: string;
  /** `AAAA-MM-DD` y `HH:MM` del comienzo, en Argentina. */
  fecha: string;
  hora: string;
  /** `null`: sin cargar. */
  comensales: number | null;
  titular: string;
  telefono?: string | undefined;
}>;

export type SalidaDeReservaDeMesa = Readonly<{
  reserva: ReservaDeMesa;
  yaEstaba: boolean;
  /** No impiden nada: el sistema avisa y el negocio decide. */
  avisos: readonly AvisoDeReservaDeMesa[];
  /** Los comensales cargados que coinciden en ese horario en la sucursal, contando esta reserva. */
  comensalesEnElHorario: number;
}>;

export type Leidos = Readonly<{
  mesaId: string;
  inicio: Date;
  comensales: number | null;
  titular: string;
  telefono: string | null;
}>;

export function leerDatos(
  entrada: EntradaDeDatosDeReservaDeMesa,
): Resultado<Leidos, ErrorDeReservas> {
  if (!ES_UUID.test(entrada.mesaId)) return err("IDENTIFICADOR_INVALIDO");
  const titular = titularDeEstadiaDesdeTexto(entrada.titular);
  if (!titular.ok) return err("TITULAR_INVALIDO");
  const telefono =
    entrada.telefono === undefined || entrada.telefono.trim() === ""
      ? null
      : telefonoDesdeTexto(entrada.telefono);
  if (telefono !== null && !telefono.ok) return err("CONTACTO_INVALIDO");
  if (entrada.comensales !== null && !comensalesDeCuenta(entrada.comensales).ok) {
    return err("COMENSALES_INVALIDOS");
  }
  const inicio = inicioDeLaReserva(entrada.fecha, entrada.hora);
  if (!inicio.ok) return inicio;
  return ok({
    mesaId: entrada.mesaId.toLowerCase(),
    inicio: inicio.valor,
    comensales: entrada.comensales,
    titular: titular.valor,
    telefono: telefono === null ? null : telefono.valor,
  });
}

/** La mesa del salón, activa y de una sucursal del alcance de quien actúa. */
export async function mesaDeSuAlcance(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  mesaId: string,
): Promise<R<Mesa>> {
  const mesa = await tx.mesas.obtener(contexto.empresaId, mesaId);
  if (mesa === null) return err("MESA_NO_ENCONTRADA");
  const alcance = await exigirLaSucursal(tx, contexto, mesa.sucursalId);
  if (!alcance.ok) return alcance;
  return mesa.activa ? ok(mesa) : err("MESA_INACTIVA");
}

export async function salidaConAvisos(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reserva: ReservaDeMesa,
  yaEstaba: boolean,
): Promise<SalidaDeReservaDeMesa> {
  const { empresaId } = contexto;
  const total = await tx.reservasDeMesa.comensalesEnElTramo(
    empresaId,
    reserva.sucursalId,
    reserva.inicio,
    reserva.fin,
  );
  const mesa = await tx.mesas.obtener(empresaId, reserva.mesaId);
  const configuracion = await tx.reservasDeMesa.configuracion(empresaId, reserva.sucursalId);
  const tope = configuracion?.topeDeComensales ?? null;
  const avisos: AvisoDeReservaDeMesa[] = [];
  if (reserva.comensales !== null && excedeLasSillas(reserva.comensales, mesa?.sillas ?? null)) {
    avisos.push("SUPERA_LAS_SILLAS");
  }
  if (tope !== null && total > tope) avisos.push("SUPERA_EL_TOPE");
  return { reserva, yaEstaba, avisos, comensalesEnElHorario: total };
}

export const paraLaConstancia = (r: ReservaDeMesa) => ({
  sucursalId: r.sucursalId,
  mesaId: r.mesaId,
  inicio: r.inicio.toISOString(),
  fin: r.fin.toISOString(),
  comensales: r.comensales,
  titular: r.titular,
  telefono: r.telefono,
  estado: r.estado,
});

export const mismosDatos = (r: ReservaDeMesa, d: Leidos): boolean =>
  r.mesaId === d.mesaId &&
  r.inicio.getTime() === d.inicio.getTime() &&
  r.comensales === d.comensales &&
  r.titular === d.titular &&
  r.telefono === d.telefono;

/**
 * Una mesa cuya cuenta ya se cerró queda libre aunque no haya terminado el horario reservado: se libera recién cuando alguien quiere ocuparla (como una retenida vencida), en la misma transacción.
 * Así ningún camino de cierre del salón o de ventas tiene que saber de reservas.
 */
async function liberarLasYaCerradas(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  r: ReservaDeMesa,
): Promise<void> {
  const { empresaId } = contexto;
  for (const s of await tx.reservasDeMesa.sentadasQueOcupan(empresaId, r.mesaId, r.inicio, r.fin)) {
    const cuenta = await cuentaPorId(tx, empresaId, s.cuentaId);
    if (cuenta?.estado === "ABIERTA") continue;
    await liberarFranjasEnTx(
      tx,
      empresaId,
      { tipo: "MESA", reservaDeMesaId: s.id, motivo: "MESA_CERRADA" },
      contexto.ahora,
    );
  }
}

export const ocupar = async (tx: TxDeReservas, contexto: ContextoOperativo, r: ReservaDeMesa) => {
  await liberarLasYaCerradas(tx, contexto, r);
  await ocuparFranjasEnTx(tx, contexto.empresaId, {
    dueno: { tipo: "MESA", reservaDeMesaId: r.id },
    franjas: [{ sucursalId: r.sucursalId, recursoId: r.mesaId, inicio: r.inicio, fin: r.fin }],
    ahora: contexto.ahora,
  });
};

/** La reserva tomada `FOR UPDATE` y con su sucursal en el alcance. */
export async function reservaBloqueada(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reservaId: string,
): Promise<R<ReservaDeMesa>> {
  const r = await tx.reservasDeMesa.bloquear(contexto.empresaId, reservaId);
  if (r === null) return err("RESERVA_DE_MESA_NO_ENCONTRADA");
  const alcance = await exigirLaSucursal(tx, contexto, r.sucursalId);
  return alcance.ok ? ok(r) : alcance;
}
