import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { diaCivilEnArgentina } from "../../../primitivas/tiempo/instante-en-argentina";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cuentaPorId } from "../../ventas/publico";
import { ES_UUID, exigirLaSucursal, prepararCaso } from "../casos-de-uso/comun";
import type { DependenciasDeReservas, TxDeReservas } from "../casos-de-uso/contrato";
import type { ErrorDeReservas } from "../casos-de-uso/errores";
import { jornadaDe } from "../casos-de-uso/jornada";
import {
  DURACION_POR_DEFECTO_DE_UNA_MESA_EN_MINUTOS,
  inicioDeLaReserva,
} from "../dominio/reservas-de-mesa";
import type {
  ConfiguracionDeReservaDeMesa,
  ReservaDeMesa,
} from "../persistencia/repositorio-de-reservas-de-mesa";
import { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS as D } from "./declaraciones";

/**
 * Lo que leen las pantallas de reserva de mesa. Solo leen y solo informan: al guardar o sentar se vuelve a decidir con la base. Filtran por la empresa y por el alcance de sucursales.
 */

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;
const LECTURA = { aislamiento: "read committed", soloLectura: true } as const;

export type ReservaDeLaAgenda = ReservaDeMesa &
  Readonly<{
    numeroDeMesa: number | null;
    sillas: number | null;
    /** Sentada cuya cuenta ya no está abierta: la mesa se muestra terminada aunque el horario siga. */
    terminada: boolean;
    terminaAlDiaSiguiente: boolean;
  }>;
export type AgendaDeMesas = Readonly<{
  reservas: readonly ReservaDeLaAgenda[];
  /** Comensales cargados de las reservas confirmadas y sentadas del día. */
  comensales: number;
  /** Cuántas de esas no los tienen cargados. */
  sinCargar: number;
}>;
export type MesaDeUnHorario = Readonly<{
  mesaId: string;
  numero: number;
  sillas: number | null;
  ocupada: boolean;
}>;
export type MesasDeUnHorario = Readonly<{
  inicio: Date;
  fin: Date;
  mesas: readonly MesaDeUnHorario[];
}>;
export type ReservaProximaDeLaMesa = Readonly<{
  reservaId: string;
  inicio: Date;
  fin: Date;
  titular: string;
  comensales: number | null;
}>;

async function estaTerminada(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  r: Pick<ReservaDeMesa, "estado" | "cuentaId">,
): Promise<boolean> {
  if (r.estado !== "SENTADA" || r.cuentaId === null) return false;
  const cuenta = await cuentaPorId(tx, contexto.empresaId, r.cuentaId);
  return cuenta?.estado !== "ABIERTA";
}

/** Las reservas de una jornada (la del corte de la sucursal) por hora. El teléfono solo lo ve quien puede reservar. */
export function armarAgendaDeMesas(dependencias: DependenciasDeReservas) {
  return async function agendaDeMesas(
    contexto: ContextoOperativo,
    entrada: Readonly<{ sucursalId: string; fecha: string }>,
  ): Promise<R<AgendaDeMesas>> {
    if (!ES_UUID.test(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO");
    const medianoche = inicioDeLaReserva(entrada.fecha, "00:00");
    if (!medianoche.ok) return medianoche;
    return dependencias.transacciones.ejecutar(
      { contexto, ...LECTURA },
      async (tx): Promise<R<AgendaDeMesas>> => {
        const previo = await prepararCaso(
          tx,
          contexto,
          dependencias.reglas,
          D.agendaDeMesas.accion,
        );
        if (!previo.ok) return previo;
        const alcance = await exigirLaSucursal(tx, contexto, entrada.sucursalId);
        if (!alcance.ok) return alcance;
        const conTelefono = await exigirAccion(dependencias.reglas, "salon.reservar_mesa", () =>
          tx.autorizacion.delActor(contexto),
        );
        const { empresaId } = contexto;
        const dia = 24 * 60 * 60 * 1000;
        const cercanas = await tx.reservasDeMesa.deLaSucursalEntre(
          empresaId,
          entrada.sucursalId,
          new Date(medianoche.valor.getTime() - dia),
          new Date(medianoche.valor.getTime() + 2 * dia),
        );
        const mesas = await tx.mesas.listar(empresaId, aSucursalId(entrada.sucursalId), true);
        const reservas: ReservaDeLaAgenda[] = [];
        for (const r of cercanas) {
          const jornada = await jornadaDe(tx, contexto, entrada.sucursalId, r.inicio);
          if (!jornada.ok) return jornada;
          if (jornada.valor !== entrada.fecha) continue;
          const mesa = mesas.find((m) => m.id === r.mesaId);
          reservas.push({
            ...r,
            telefono: conTelefono.ok ? r.telefono : null,
            numeroDeMesa: mesa?.numero ?? null,
            sillas: mesa?.sillas ?? null,
            terminada: await estaTerminada(tx, contexto, r),
            terminaAlDiaSiguiente: diaCivilEnArgentina(r.fin) > entrada.fecha,
          });
        }
        const vigentes = reservas.filter(
          (r) => r.estado === "CONFIRMADA" || r.estado === "SENTADA",
        );
        return ok({
          reservas,
          comensales: vigentes.reduce((n, r) => n + (r.comensales ?? 0), 0),
          sinCargar: vigentes.filter((r) => r.comensales === null).length,
        });
      },
    );
  };
}

/** Las mesas activas de la sucursal para un día y hora, con cuáles están ocupadas y hasta qué hora sería. `exceptoReservaId`: la que se está editando no cuenta. */
export function armarMesasDeUnHorario(dependencias: DependenciasDeReservas) {
  return async function mesasDeUnHorario(
    contexto: ContextoOperativo,
    entrada: Readonly<{
      sucursalId: string;
      fecha: string;
      hora: string;
      exceptoReservaId?: string | undefined;
    }>,
  ): Promise<R<MesasDeUnHorario>> {
    const excepto = entrada.exceptoReservaId ?? null;
    if (!ES_UUID.test(entrada.sucursalId) || (excepto !== null && !ES_UUID.test(excepto))) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const inicio = inicioDeLaReserva(entrada.fecha, entrada.hora);
    if (!inicio.ok) return inicio;
    return dependencias.transacciones.ejecutar(
      { contexto, ...LECTURA },
      async (tx): Promise<R<MesasDeUnHorario>> => {
        const previo = await prepararCaso(
          tx,
          contexto,
          dependencias.reglas,
          D.mesasDeUnHorario.accion,
        );
        if (!previo.ok) return previo;
        const alcance = await exigirLaSucursal(tx, contexto, entrada.sucursalId);
        if (!alcance.ok) return alcance;
        const { empresaId } = contexto;
        const propia = excepto === null ? null : await tx.reservasDeMesa.porId(empresaId, excepto);
        // La que se edita conserva lo que duraba, igual que al guardar.
        const configuracion = await tx.reservasDeMesa.configuracion(empresaId, entrada.sucursalId);
        const duracion =
          propia === null
            ? (configuracion?.duracionMinutos ?? DURACION_POR_DEFECTO_DE_UNA_MESA_EN_MINUTOS) *
              60_000
            : propia.fin.getTime() - propia.inicio.getTime();
        const fin = new Date(inicio.valor.getTime() + duracion);
        const ocupadas = new Set<string>();
        for (const o of await tx.reservasDeMesa.ocupacionesDeMesasEntre(
          empresaId,
          entrada.sucursalId,
          inicio.valor,
          fin,
        )) {
          if (o.reservaId === excepto || (await estaTerminada(tx, contexto, o))) continue;
          ocupadas.add(o.mesaId);
        }
        const mesas = await tx.mesas.listar(empresaId, aSucursalId(entrada.sucursalId), false);
        return ok({
          inicio: inicio.valor,
          fin,
          mesas: mesas.map((m) => ({
            mesaId: m.id,
            numero: m.numero,
            sillas: m.sillas,
            ocupada: ocupadas.has(m.id),
          })),
        });
      },
    );
  };
}

/** La duración y el tope que rigen en la sucursal (sin nada guardado, 90 minutos, sin tope y `version` nula). */
export function armarConfiguracionDeReservasDeMesa(dependencias: DependenciasDeReservas) {
  return async function configuracionDeReservasDeMesa(
    contexto: ContextoOperativo,
    entrada: Readonly<{ sucursalId: string }>,
  ): Promise<R<ConfiguracionDeReservaDeMesa>> {
    if (!ES_UUID.test(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO");
    return dependencias.transacciones.ejecutar(
      { contexto, ...LECTURA },
      async (tx): Promise<R<ConfiguracionDeReservaDeMesa>> => {
        const previo = await prepararCaso(
          tx,
          contexto,
          dependencias.reglas,
          D.configuracionDeReservasDeMesa.accion,
        );
        if (!previo.ok) return previo;
        const alcance = await exigirLaSucursal(tx, contexto, entrada.sucursalId);
        if (!alcance.ok) return alcance;
        const guardada = await tx.reservasDeMesa.configuracion(
          contexto.empresaId,
          entrada.sucursalId,
        );
        return ok(
          guardada ?? {
            duracionMinutos: DURACION_POR_DEFECTO_DE_UNA_MESA_EN_MINUTOS,
            topeDeComensales: null,
            version: null,
          },
        );
      },
    );
  };
}

/**
 * Para el aviso al abrir una mesa: la próxima reserva CONFIRMADA que ya empezó o empieza dentro de lo que dura una reserva en esa sucursal. SUPUESTO (DEC-RES-235). `null`: no hay ninguna.
 */
export function armarReservaProximaDeLaMesa(dependencias: DependenciasDeReservas) {
  return async function reservaProximaDeLaMesa(
    contexto: ContextoOperativo,
    entrada: Readonly<{ mesaId: string }>,
  ): Promise<R<ReservaProximaDeLaMesa | null>> {
    if (!ES_UUID.test(entrada.mesaId)) return err("IDENTIFICADOR_INVALIDO");
    return dependencias.transacciones.ejecutar(
      { contexto, ...LECTURA },
      async (tx): Promise<R<ReservaProximaDeLaMesa | null>> => {
        const previo = await prepararCaso(
          tx,
          contexto,
          dependencias.reglas,
          D.reservaProximaDeLaMesa.accion,
        );
        if (!previo.ok) return previo;
        const { empresaId } = contexto;
        const mesa = await tx.mesas.obtener(empresaId, entrada.mesaId);
        if (mesa === null) return err("MESA_NO_ENCONTRADA");
        const alcance = await exigirLaSucursal(tx, contexto, mesa.sucursalId);
        if (!alcance.ok) return alcance;
        const configuracion = await tx.reservasDeMesa.configuracion(empresaId, mesa.sucursalId);
        const margen =
          (configuracion?.duracionMinutos ?? DURACION_POR_DEFECTO_DE_UNA_MESA_EN_MINUTOS) * 60_000;
        const r = await tx.reservasDeMesa.proximaConfirmada(
          empresaId,
          mesa.id,
          contexto.ahora,
          new Date(contexto.ahora.getTime() + margen),
        );
        return ok(
          r === null
            ? null
            : {
                reservaId: r.id,
                inicio: r.inicio,
                fin: r.fin,
                titular: r.titular,
                comensales: r.comensales,
              },
        );
      },
    );
  };
}
