import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { EstadoDeEstadia } from "../dominio/estadias";
import type { RepositorioDeEstadiasCliente } from "./tipos-de-estadias-cliente";
import type { RepositorioDeEstadiasDeshacer } from "./tipos-de-estadias-deshacer";

export type {
  AccionDeshacible,
  AccionHecha,
  AltaDeDeshacer,
  RepositorioDeEstadiasDeshacer,
} from "./tipos-de-estadias-deshacer";

export type {
  RepositorioDeEstadiasCliente,
  ResultadoDeVincularEstadia,
  ResultadoDeVincularLasDeLaReserva,
} from "./tipos-de-estadias-cliente";

/** Los tipos y el contrato del repositorio de estadías (0173); la implementación con Kysely está en `repositorio-de-estadias.ts`. */

export type Estadia = Readonly<{
  id: string;
  sucursalId: string;
  /** La habitación de hoy (la de la última noche). */
  habitacionId: string;
  /** La primera noche. */
  entrada: string;
  /** El primer día libre otra vez (la noche de ese día NO se ocupa). */
  salida: string;
  titular: string;
  telefono: string | null;
  email: string | null;
  documentoTipo: string | null;
  documentoNumero: string | null;
  adultos: number;
  menores: number;
  /** Texto decimal con punto (ADR-006), en pesos; `null` si no se pactó. */
  importePactado: string | null;
  nota: string | null;
  /** El armado y la cama elegidos (opcionales: sin especificar). */
  armadoId: string | null;
  camaId: string | null;
  /** La reserva (cabecera) de la que forma parte; `null` en una estadía suelta. */
  reservaId: string | null;
  /** El cliente (`parte`) de la estadía, fijado una vez (0178); `null` si aún no se vinculó. */
  parteId: string | null;
  estado: EstadoDeEstadia;
  creadaPor: string;
  motivoDeCancelacion: string | null;
  version: number;
}>;

export type AltaDeEstadia = Readonly<{
  id: string;
  sucursalId: string;
  habitacionId: string;
  entrada: string;
  salida: string;
  datos: DatosDeLaEstadia;
  armadoId: string | null;
  camaId: string | null;
  /** Solo al dar de alta: la reserva ya existe (su número ya es definitivo). */
  reservaId?: string | null;
  creadaPor: string;
  dadaDeAltaEn: Date;
}>;

/** Lo que se corrige de una estadía abierta. */
export type DatosDeLaEstadia = Readonly<{
  titular: string;
  telefono: string | null;
  email: string | null;
  documentoTipo: string | null;
  documentoNumero: string | null;
  adultos: number;
  menores: number;
  importePactado: string | null;
  nota: string | null;
}>;

export type AltaDeOcupacionDeEstadia = Readonly<{
  sucursalId: string;
  habitacionId: string;
  estadiaId: string;
  desde: string;
  hasta: string;
  creadaEn: Date;
  /** Bajo qué bloqueo conviven estas noches (0314); solo para conservar lo que ya tenía. */
  bajoBloqueoId?: string | null;
}>;

export type MotivoDeLiberacionDeEstadia =
  | "ESTADIA_CANCELADA"
  | "NO_SHOW"
  | "SALIDA_ANTICIPADA"
  | "ESTADIA_REPROGRAMADA"
  | "BLOQUEO_CARGADO"
  | "BLOQUEO_RETIRADO";

/** Un tramo de la estadía: las noches `[desde, hasta)` en una habitación (hay más de uno si se cambió de habitación con el huésped adentro). */
export type OcupacionDeEstadia = Readonly<{
  habitacionId: string;
  desde: string;
  hasta: string;
  bajoBloqueoId: string | null;
}>;

/** Una estadía abierta con noches bajo un bloqueo, de hoy en adelante: lo que está «Para resolver». */
export type EstadiaParaResolver = Readonly<{
  estadiaId: string;
  reservaId: string | null;
  titular: string;
  habitacion: string;
  /** La primera noche bajo bloqueo. */
  desde: string;
  /** El día siguiente a la última. */
  hasta: string;
}>;

export type FiltroDeEstadias = Readonly<{
  /** Solo estas; sin dato, todas. */
  estados?: readonly EstadoDeEstadia[] | undefined;
  /** Las que tienen alguna noche en `[desde, hasta)` (fechas civiles); sin dato, sin tope. */
  desde?: string | undefined;
  hasta?: string | undefined;
}>;

export type EstadiaDeLaLista = Estadia &
  Readonly<{
    /** El nombre de la habitación de hoy. */
    habitacion: string;
    /** Las noches que cubre (`salida` − `entrada`; la base las cuenta). */
    noches: number;
  }>;

/** Las estadías frente a los bloqueos (0314). */
export interface RepositorioDeEstadiasBloqueos {
  /** Las estadías abiertas con alguna noche de `[desde, hasta)` en esa habitación, por id ascendente (el orden en que se toman). */
  abiertasConNochesEn(
    empresa: EmpresaId,
    habitacionId: string,
    desde: string,
    hasta: string,
  ): Promise<readonly string[]>;
  /**
   * Las estadías abiertas de la habitación cuya PRESENCIA toca `[inicio, fin)` (`fin` `null`: sin fin), por id: de la hora de entrada de la habitación del día en que llega (ya, si está adentro) a su hora de
   * salida del día en que se va. Es para avisar: no toma ningún candado.
   */
  presentesEntre(
    empresa: EmpresaId,
    habitacionId: string,
    inicio: Date,
    fin: Date | null,
  ): Promise<readonly string[]>;
  /** Las estadías con noches marcadas por ese bloqueo, por id ascendente. */
  marcadasPorElBloqueo(empresa: EmpresaId, bloqueoId: string): Promise<readonly string[]>;
  /** Las de `sucursales` (`null` = todas) con noches bajo un bloqueo desde `hoy`, por primera noche. */
  paraResolver(
    empresa: EmpresaId,
    sucursales: readonly string[] | null,
    hoy: string,
  ): Promise<readonly EstadiaParaResolver[]>;
}

/**
 * Las estadías y la ocupación de agenda que las respalda (0173). El alta es `INSERT ... ON CONFLICT DO NOTHING` sobre el id que manda la pantalla. La base impide que dos ocupaciones vigentes de
 * una habitación se superpongan (exclusión) y que una estadía quede sin sus noches o con otras (control diferido al confirmar): quien inserta una ocupación sobre noches ocupadas recibe esa
 * violación, no una lectura previa. Cada cambio de estado es un `UPDATE` condicionado al estado de partida (0 filas = ya no estaba así, nunca un éxito); no se borra nada.
 */
export interface RepositorioDeEstadias
  extends
    RepositorioDeEstadiasCliente,
    RepositorioDeEstadiasBloqueos,
    RepositorioDeEstadiasDeshacer {
  /** Cuándo se canceló; `null` si no está cancelada. */
  canceladaEn(empresa: EmpresaId, id: string): Promise<Date | null>;
  /** `undefined` si ya había una estadía con ese id. */
  insertar(empresa: EmpresaId, alta: AltaDeEstadia): Promise<Estadia | undefined>;
  /** Las noches de la ocupación, `[desde, hasta)`. Una superposición con otra ocupación vigente de la habitación sale como `Superposicion`. */
  ocupar(empresa: EmpresaId, ocupacion: AltaDeOcupacionDeEstadia): Promise<void>;
  porId(empresa: EmpresaId, id: string): Promise<Estadia | null>;
  /** Como `porId`, de una tanda en una sola lectura. */
  porIds(empresa: EmpresaId, ids: readonly string[]): Promise<readonly Estadia[]>;
  /** Toma `FOR UPDATE` todas las estadías de la reserva, por id. */
  bloquearLasDeLaReserva(empresa: EmpresaId, reservaId: string): Promise<void>;
  /** Las estadías de una reserva, por id ascendente. */
  delaReserva(empresa: EmpresaId, reservaId: string): Promise<readonly Estadia[]>;
  /** La estadía tomada `FOR UPDATE`: dos cambios a la vez sobre ella se serializan. */
  bloquear(empresa: EmpresaId, id: string): Promise<Estadia | null>;
  /** Los tramos vigentes de la estadía, por noche. */
  ocupacionesVigentes(
    empresa: EmpresaId,
    estadiaId: string,
  ): Promise<readonly OcupacionDeEstadia[]>;
  /** Pasa a liberadas todas las ocupaciones vigentes de la estadía; devuelve cuántas. */
  liberarOcupaciones(
    empresa: EmpresaId,
    estadiaId: string,
    motivo: MotivoDeLiberacionDeEstadia,
    en: Date,
  ): Promise<number>;
  /** `null` si la versión ya no es la esperada o la estadía ya no está abierta. */
  corregirDatos(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    datos: DatosDeLaEstadia,
  ): Promise<Estadia | null>;
  /** Cambia fechas y habitación de una estadía abierta. `null` si la versión ya no es la esperada o ya no está abierta. */
  reprogramar(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    cambio: Readonly<{ habitacionId: string; entrada: string; salida: string }>,
  ): Promise<Estadia | null>;
  /** Cambia el armado y la cama de una estadía abierta (`null` = sin especificar). `null` si la versión ya no es la esperada o ya no está abierta. */
  cambiarArmadoYCama(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    cambio: Readonly<{ armadoId: string | null; camaId: string | null }>,
  ): Promise<Estadia | null>;
  /** CONFIRMADA → EN_CASA. `null` si ya no estaba confirmada. */
  registrarEntrada(
    empresa: EmpresaId,
    id: string,
    hecho: Readonly<{ por: string; en: Date }>,
  ): Promise<Estadia | null>;
  /** EN_CASA → FINALIZADA, con la salida efectiva. `null` si ya no estaba en casa. */
  registrarSalida(
    empresa: EmpresaId,
    id: string,
    hecho: Readonly<{ por: string; en: Date; salida: string }>,
  ): Promise<Estadia | null>;
  /** CONFIRMADA → CANCELADA. `null` si ya no estaba confirmada. */
  cancelar(
    empresa: EmpresaId,
    id: string,
    hecho: Readonly<{ por: string; en: Date; motivo: string }>,
  ): Promise<Estadia | null>;
  /** CONFIRMADA → NO_SHOW. `null` si ya no estaba confirmada. */
  marcarNoShow(
    empresa: EmpresaId,
    id: string,
    hecho: Readonly<{ por: string; en: Date }>,
  ): Promise<Estadia | null>;
  /** La estadía con el nombre de su habitación y sus noches, como la lista. */
  deLaListaPorId(empresa: EmpresaId, id: string): Promise<EstadiaDeLaLista | null>;
  /** Las estadías de las sucursales dadas (`null` = todas), con el nombre de su habitación, por día de entrada. */
  listar(
    empresa: EmpresaId,
    sucursales: readonly string[] | null,
    filtro: FiltroDeEstadias,
  ): Promise<readonly EstadiaDeLaLista[]>;
}
