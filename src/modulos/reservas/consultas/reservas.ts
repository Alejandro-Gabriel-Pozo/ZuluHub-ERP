import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import { ES_UUID } from "../casos-de-uso/comun";
import { avisoDeHorario, type AvisoDeHorario } from "../dominio/aviso-de-horario";
import { jornadaDeHoy } from "../casos-de-uso/jornada";
import { motivoSinConsumos, type MotivoSinConsumos } from "../casos-de-uso/motivo-sin-consumos";
import type { DependenciasDeReservas, TxDeReservas } from "../casos-de-uso/contrato";
import type { ErrorDeReservas } from "../casos-de-uso/errores";
import type { EstadiaDeLaLista } from "../persistencia/repositorio-de-estadias";
import type { Reserva } from "../persistencia/repositorio-de-reservas";
import { inicioDelDiaEnArgentina } from "../../../primitivas/tiempo/instante-en-argentina";
import { estadoAlEntrar, type EstadoAlEntrar } from "../casos-de-uso/estado-de-bloqueo";
import type { NochesBloqueadas } from "../persistencia/repositorio-de-bloqueos";
import { haySenaResuelta, haySenaSinResolver } from "./cobros-en-tx";
import { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS as D } from "./declaraciones";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

const LECTURA = { aislamiento: "read committed", soloLectura: true } as const;

export type EntradaDeLaFichaDeReserva = Readonly<{ reservaId: string }>;
/** La estadía de la ficha, con si permite cargar consumos a la habitación (0254). */
export type HabitacionDeLaFicha = EstadiaDeLaLista &
  Readonly<{
    permiteConsumos: boolean;
    motivoSinConsumos: MotivoSinConsumos | null;
    /** Cancelada o no presentada con seña sin resolver. */
    senaPendiente: boolean;
    /** Cancelada o no presentada con seña retenida o dejada a favor. */
    senaResuelta: boolean;
    /** Solo en una confirmada: lo bloqueado de su habitación entre la jornada y la salida (se avisa al registrar la entrada, no la frena). */
    bloqueosAlEntrar: readonly BloqueoAlEntrar[];
    /** Entrada antes de hora o salida tarde (`avisoDeHorario`): avisa, no traba. */
    horario: AvisoDeHorario | null;
  }>;

export type FichaDeReserva = Readonly<{
  reserva: Reserva;
  /** Sus habitaciones (una estadía cada una), por id. El estado, las personas y el total de la reserva se derivan de ellas: no se guardan. */
  habitaciones: readonly HabitacionDeLaFicha[];
  /** El día de negocio de ahora en la sucursal (con su corte): con él se decide «No se presentó», como en el servidor. */
  jornada: string;
}>;

/**
 * Por noches: las noches (`desde`, `hasta`) y el motivo. De hora o sin fin, además sus horas y su `estado`: `EN_CURSO` impide la entrada; `TERMINADO` (hace menos de 24 horas) y `PROGRAMADO` solo avisan.
 */
export type BloqueoAlEntrar = NochesBloqueadas &
  Readonly<{
    horaDesde?: string | null;
    horaHasta?: string | null;
    sinFin?: boolean;
    estado?: EstadoAlEntrar;
  }>;

const UN_DIA_EN_MS = 86_400_000;

/** Lo que se avisa de una habitación al registrar la entrada: por noches, de la jornada a la salida; de hora o sin fin, lo que está en curso o programado hasta la salida y lo terminado en las últimas 24 horas. */
async function bloqueosAlEntrarDe(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  habitacionId: string,
  jornada: string,
  salida: string,
): Promise<readonly BloqueoAlEntrar[]> {
  const porNoches = await tx.bloqueos.sobreLasNoches(
    contexto.empresaId,
    habitacionId,
    jornada,
    salida,
  );
  const { ahora } = contexto;
  const porHora = (
    await tx.bloqueos.porHoraDeLaHabitacion(
      contexto.empresaId,
      habitacionId,
      new Date(ahora.getTime() - UN_DIA_EN_MS),
      inicioDelDiaEnArgentina(salida),
    )
  ).map((b) => ({
    desde: b.desde,
    hasta: b.hasta,
    motivo: b.motivo,
    horaDesde: b.horaDesde,
    horaHasta: b.horaHasta,
    sinFin: b.sinFin,
    estado: estadoAlEntrar(b, jornada, ahora),
  }));
  // Si hay uno en curso, el que terminó no se manda: es el mismo arreglo renovado y serían dos avisos que se contradicen.
  const enCurso = porHora.some((b) => b.estado === "EN_CURSO");
  return [...porNoches, ...porHora.filter((b) => !enCurso || b.estado !== "TERMINADO")];
}

/** La hora de la habitación contra la de registro; de una cerrada no se lee nada. */
async function horarioDe(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadia: EstadiaDeLaLista,
): Promise<AvisoDeHorario | null> {
  if (estadia.estado !== "CONFIRMADA" && estadia.estado !== "EN_CASA") return null;
  const habitacion = await tx.habitaciones.porId(contexto.empresaId, estadia.habitacionId);
  if (habitacion === null) return null;
  const hecha =
    estadia.estado === "EN_CASA"
      ? await tx.estadias.accionHecha(contexto.empresaId, estadia.id)
      : null;
  return avisoDeHorario({
    ...estadia,
    horaEntrada: habitacion.horaEntrada,
    horaSalida: habitacion.horaSalida,
    entradaRegistradaEn: hecha?.hechaEn ?? null,
    ahora: contexto.ahora,
  });
}

/** La ficha de una reserva con todas sus habitaciones (guard `estadias.ver`; la sucursal de la reserva en el alcance de quien mira). Solo lee. */
export function crearConsultasDeLaReserva(dependencias: DependenciasDeReservas) {
  return {
    verReserva: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeLaFichaDeReserva,
    ): Promise<R<FichaDeReserva>> => {
      if (typeof entrada.reservaId !== "string" || !ES_UUID.test(entrada.reservaId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<FichaDeReserva>> => {
          const permiso = await exigirAccion(dependencias.reglas, D.verReserva.accion, () =>
            tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const opera = comprobarQueOpera(
            contexto.empresaId,
            await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
          );
          if (!opera.ok) return opera;
          const reserva = await tx.reservas.porId(contexto.empresaId, entrada.reservaId);
          if (reserva === null) return err("RESERVA_NO_ENCONTRADA");
          const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
          const enAlcance = exigirSucursal(alcance, aSucursalId(reserva.sucursalId));
          if (!enAlcance.ok) return enAlcance;
          const estadias = await tx.estadias.delaReserva(contexto.empresaId, reserva.id);
          const jornada = await jornadaDeHoy(tx, contexto, reserva.sucursalId);
          if (!jornada.ok) return jornada;
          const habitaciones: HabitacionDeLaFicha[] = [];
          // El motivo de un bloqueo es de quien puede ver los bloqueos: sin ese permiso el aviso dice solo las noches.
          const veElMotivo = (
            await exigirAccion(dependencias.reglas, "bloqueos.ver", () =>
              tx.autorizacion.delActor(contexto),
            )
          ).ok;
          for (const e of estadias) {
            const fila = await tx.estadias.deLaListaPorId(contexto.empresaId, e.id);
            if (fila === null) continue;
            const permite = await tx.cuentasDeEstadia.permiteConsumos(contexto.empresaId, fila.id);
            const huesped =
              fila.parteId === null
                ? null
                : await tx.partes.obtener(contexto.empresaId, fila.parteId);
            const cuenta = await tx.cuentasDeEstadia.principalDe(contexto.empresaId, fila.id);
            habitaciones.push({
              ...fila,
              bloqueosAlEntrar:
                fila.estado === "CONFIRMADA"
                  ? (
                      await bloqueosAlEntrarDe(
                        tx,
                        contexto,
                        fila.habitacionId,
                        jornada.valor,
                        fila.salida,
                      )
                    ).map((b) => (veElMotivo ? b : { ...b, motivo: "" }))
                  : [],
              horario: await horarioDe(tx, contexto, fila),
              permiteConsumos: permite === true,
              motivoSinConsumos: motivoSinConsumos(permite === true, huesped, cuenta),
              senaPendiente:
                (fila.estado === "CANCELADA" || fila.estado === "NO_SHOW") &&
                (await haySenaSinResolver(tx, contexto, fila.id)),
              senaResuelta:
                (fila.estado === "CANCELADA" || fila.estado === "NO_SHOW") &&
                (await haySenaResuelta(tx, contexto, fila.id)),
            });
          }
          return ok({ reserva, habitaciones, jornada: jornada.valor });
        },
      );
    },
    /** De la factura de una estadía a su reserva (guard `estadias.ver`; la sucursal en el alcance): `null` si el comprobante no es de una estadía o no se la puede ver. */
    reservaDeUnaFactura: async (
      contexto: ContextoOperativo,
      entrada: Readonly<{ comprobanteId: string }>,
    ): Promise<R<Readonly<{ reservaId: string; sucursalId: string }> | null>> => {
      if (typeof entrada.comprobanteId !== "string" || !ES_UUID.test(entrada.comprobanteId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<Readonly<{ reservaId: string; sucursalId: string }> | null>> => {
          const permiso = await exigirAccion(
            dependencias.reglas,
            D.reservaDeUnaFactura.accion,
            () => tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const opera = comprobarQueOpera(
            contexto.empresaId,
            await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
          );
          if (!opera.ok) return opera;
          const suya = await tx.facturacionDeEstadia.reservaDeLaFactura(
            contexto.empresaId,
            entrada.comprobanteId,
          );
          if (suya === null) return ok(null);
          const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
          return exigirSucursal(alcance, aSucursalId(suya.sucursalId)).ok ? ok(suya) : ok(null);
        },
      );
    },
  };
}
