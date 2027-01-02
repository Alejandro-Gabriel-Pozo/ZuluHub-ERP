import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import { ES_UUID, hoyDelPedido } from "../casos-de-uso/comun";
import type { DependenciasDeReservas, TxDeReservas } from "../casos-de-uso/contrato";
import type { ErrorDeReservas } from "../casos-de-uso/errores";
import type { Habitacion, TipoDeLaHabitacion } from "../persistencia/repositorio-de-habitaciones";
import type { CapacidadVigente, TipoDeHabitacion } from "../persistencia/repositorio-de-tipos";
import type { TipoDeEmpresa } from "../persistencia/repositorio-de-tipos-de-empresa";
import { crearConsultasDeArmados } from "./armados";
import { armarProfesionalesLibres } from "./turnos";
import { crearConsultasDeBloqueos } from "./bloqueos";
import { crearConsultasDeEstadias } from "./estadias";
import { crearConsultasDePrecio } from "./precio";
import { crearConsultasDeCuenta } from "./cuenta";
import { crearConsultaDelAvisoDeSalida } from "./aviso-de-salida";
import { crearConsultaDeFichasParecidas } from "./fichas-parecidas";
import { crearConsultasParaCargar } from "./para-cargar";
import { crearConsultaDelHuespedRecurrente } from "./huesped-recurrente";
import { crearConsultaDePoliticaDeCancelacion } from "./politica-de-cancelacion";
import { crearConsultasDeLaReserva } from "./reservas";
import { crearConsultasDeDisponibilidad } from "./disponibilidad";
import { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS as D } from "./declaraciones";
import {
  armarAgendaDeMesas,
  armarConfiguracionDeReservasDeMesa,
  armarMesasDeUnHorario,
  armarReservaProximaDeLaMesa,
} from "./reservas-de-mesa";
import { vigenteYProxima } from "../dominio/vigencia";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

const LECTURA = { aislamiento: "read committed", soloLectura: true } as const;

export type TipoParaLaLista = Readonly<{
  tipo: TipoDeHabitacion;
  /** La que rige hoy (todo tipo nace con una, desde el día del alta). */
  capacidad: CapacidadVigente | null;
  /** Un cambio de capacidad programado, si lo hay. */
  proximaCapacidad: CapacidadVigente | null;
  /** Cuántas habitaciones sin baja tienen este tipo hoy. */
  habitaciones: number;
}>;

export type HabitacionParaLaLista = Readonly<{
  habitacion: Habitacion;
  /** El tipo que rige hoy (`null` si la habitación todavía no empezó). */
  tipo: TipoDeLaHabitacion | null;
  /** Un cambio de tipo programado, si lo hay. */
  proximoTipo: TipoDeLaHabitacion | null;
}>;

/**
 * `sucursalId`: solo esa sucursal (la sucursal de trabajo de la pantalla). Tiene que tener forma de id y estar en el alcance de quien mira; sin él, todas las del alcance.
 * Previene: que la pantalla de una sucursal muestre los tipos o las habitaciones de otra de la misma empresa.
 */
export type EntradaDeLaListaDeTipos = Readonly<{
  incluirInactivos?: boolean | undefined;
  sucursalId?: string | undefined;
}>;
export type EntradaDeLaListaDeHabitaciones = Readonly<{
  incluirDadasDeBaja?: boolean | undefined;
  sucursalId?: string | undefined;
}>;

/** El filtro de sucursal: nada (todas las del alcance) o un id con forma de id; cualquier otra cosa se rechaza. */
function sucursalPedida(valor: unknown): Resultado<string | null, "IDENTIFICADOR_INVALIDO"> {
  if (valor === undefined) return ok(null);
  return typeof valor === "string" && ES_UUID.test(valor)
    ? ok(valor)
    : err("IDENTIFICADOR_INVALIDO");
}

/** Un filtro de la lista: solo un booleano (o nada); cualquier otra cosa se rechaza. */
function booleano(valor: unknown): Resultado<boolean, "FILTRO_INVALIDO"> {
  if (valor === undefined) return ok(false);
  return typeof valor === "boolean" ? ok(valor) : err("FILTRO_INVALIDO");
}

/**
 * Lo previo de una lectura: el guard con la acción de la consulta, que la empresa opere y el alcance de sucursales de quien mira (`null` = todas). Con una sucursal pedida, esa sola,
 * si está en el alcance (si no, `SUCURSAL_FUERA_DE_ALCANCE`). Cierra por defecto.
 */
async function entrar(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeReservas,
  accion: "tipos_de_habitacion.ver" | "habitaciones.ver",
  sucursal: string | null,
): Promise<R<readonly string[] | null>> {
  const permiso = await exigirAccion(dependencias.reglas, accion, () =>
    tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return permiso;
  const opera = comprobarQueOpera(
    contexto.empresaId,
    await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
  );
  if (!opera.ok) return opera;
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  if (sucursal !== null) {
    const enAlcance = exigirSucursal(alcance, aSucursalId(sucursal));
    return enAlcance.ok ? ok([sucursal]) : enAlcance;
  }
  return ok(alcance === "TODAS" ? null : alcance.map(String));
}

/** Agrupa filas por una clave. */
function porClave<T>(filas: readonly T[], clave: (f: T) => string): Map<string, T[]> {
  const mapa = new Map<string, T[]>();
  for (const fila of filas) {
    const lista = mapa.get(clave(fila));
    if (lista === undefined) mapa.set(clave(fila), [fila]);
    else lista.push(fila);
  }
  return mapa;
}

/**
 * Las listas de la configuración de Reservas: los tipos de habitación (con la capacidad de hoy, el próximo cambio y cuántas habitaciones lo tienen hoy) y las habitaciones (con su
 * tipo de hoy y el próximo cambio). Solo las sucursales del alcance de quien mira. Los inactivos y las dadas de baja se ven si se piden (no se borran).
 */
export function crearConsultasDeReservas(dependencias: DependenciasDeReservas) {
  return {
    /** Los tipos de habitación activos de la EMPRESA (no son de una sucursal). */
    listarTiposDeEmpresa: async (
      contexto: ContextoOperativo,
    ): Promise<R<readonly TipoDeEmpresa[]>> =>
      dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const alcance = await entrar(
          tx,
          contexto,
          dependencias,
          D.listarTiposDeEmpresa.accion,
          null,
        );
        if (!alcance.ok) return alcance;
        return ok(await tx.tiposDeEmpresa.listar(contexto.empresaId));
      }),

    listarTiposDeHabitacion: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeLaListaDeTipos = {},
    ): Promise<R<readonly TipoParaLaLista[]>> => {
      const inactivos = booleano(entrada.incluirInactivos);
      if (!inactivos.ok) return inactivos;
      const sucursal = sucursalPedida(entrada.sucursalId);
      if (!sucursal.ok) return sucursal;
      const hoy = hoyDelPedido(contexto);
      if (!hoy.ok) return hoy;
      return dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const alcance = await entrar(
          tx,
          contexto,
          dependencias,
          D.listarTiposDeHabitacion.accion,
          sucursal.valor,
        );
        if (!alcance.ok) return alcance;
        const { empresaId } = contexto;
        const tipos = await tx.tiposDeHabitacion.listar(empresaId, alcance.valor, inactivos.valor);
        const capacidades = porClave(
          await tx.tiposDeHabitacion.capacidadesDe(
            empresaId,
            tipos.map((t) => t.id),
          ),
          (c) => c.tipoId,
        );
        const habitaciones = await tx.habitaciones.listar(
          empresaId,
          alcance.valor,
          false,
          hoy.valor,
        );
        const asignaciones = porClave(
          await tx.habitaciones.tiposDe(
            empresaId,
            habitaciones.map((h) => h.id),
          ),
          (a) => a.habitacionId,
        );
        const cuenta = new Map<string, number>();
        for (const h of habitaciones) {
          const { vigente } = vigenteYProxima(asignaciones.get(h.id) ?? [], hoy.valor);
          if (vigente !== null) cuenta.set(vigente.tipoId, (cuenta.get(vigente.tipoId) ?? 0) + 1);
        }
        return ok(
          tipos.map((tipo) => {
            const { vigente, proxima } = vigenteYProxima(capacidades.get(tipo.id) ?? [], hoy.valor);
            return {
              tipo,
              capacidad: vigente,
              proximaCapacidad: proxima,
              habitaciones: cuenta.get(tipo.id) ?? 0,
            };
          }),
        );
      });
    },

    listarHabitaciones: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeLaListaDeHabitaciones = {},
    ): Promise<R<readonly HabitacionParaLaLista[]>> => {
      const dadasDeBaja = booleano(entrada.incluirDadasDeBaja);
      if (!dadasDeBaja.ok) return dadasDeBaja;
      const sucursal = sucursalPedida(entrada.sucursalId);
      if (!sucursal.ok) return sucursal;
      const hoy = hoyDelPedido(contexto);
      if (!hoy.ok) return hoy;
      return dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const alcance = await entrar(
          tx,
          contexto,
          dependencias,
          D.listarHabitaciones.accion,
          sucursal.valor,
        );
        if (!alcance.ok) return alcance;
        const { empresaId } = contexto;
        const habitaciones = await tx.habitaciones.listar(
          empresaId,
          alcance.valor,
          dadasDeBaja.valor,
          hoy.valor,
        );
        const asignaciones = porClave(
          await tx.habitaciones.tiposDe(
            empresaId,
            habitaciones.map((h) => h.id),
          ),
          (a) => a.habitacionId,
        );
        return ok(
          habitaciones.map((habitacion) => {
            const { vigente, proxima } = vigenteYProxima(
              asignaciones.get(habitacion.id) ?? [],
              hoy.valor,
            );
            return { habitacion, tipo: vigente, proximoTipo: proxima };
          }),
        );
      });
    },
    ...crearConsultasDeBloqueos(dependencias),
    ...crearConsultasDeEstadias(dependencias),
    ...crearConsultasDePrecio(dependencias),
    ...crearConsultasDeCuenta(dependencias),
    ...crearConsultaDelAvisoDeSalida(dependencias),
    ...crearConsultaDeFichasParecidas(dependencias),
    ...crearConsultasParaCargar(dependencias),
    ...crearConsultaDePoliticaDeCancelacion(dependencias),
    ...crearConsultaDelHuespedRecurrente(dependencias),
    ...crearConsultasDeArmados(dependencias),
    ...crearConsultasDeLaReserva(dependencias),
    ...crearConsultasDeDisponibilidad(dependencias),
    profesionalesLibres: armarProfesionalesLibres(dependencias),
    agendaDeMesas: armarAgendaDeMesas(dependencias),
    mesasDeUnHorario: armarMesasDeUnHorario(dependencias),
    configuracionDeReservasDeMesa: armarConfiguracionDeReservasDeMesa(dependencias),
    reservaProximaDeLaMesa: armarReservaProximaDeLaMesa(dependencias),
  } satisfies Record<keyof typeof D, unknown>;
}

export type ConsultasDeReservas = ReturnType<typeof crearConsultasDeReservas>;
