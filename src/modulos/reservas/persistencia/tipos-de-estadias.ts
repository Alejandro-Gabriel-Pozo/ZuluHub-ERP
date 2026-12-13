import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { EstadoDeEstadia } from "../dominio/estadias";
import type { DatosParaReconocerAlHuesped } from "../dominio/huesped-recurrente";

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
}>;

export type MotivoDeLiberacionDeEstadia =
  "ESTADIA_CANCELADA" | "NO_SHOW" | "SALIDA_ANTICIPADA" | "ESTADIA_REPROGRAMADA";

/** Un tramo de la estadía: las noches `[desde, hasta)` en una habitación (hay más de uno si se cambió de habitación con el huésped adentro). */
export type OcupacionDeEstadia = Readonly<{
  habitacionId: string;
  desde: string;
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

/**
 * Las estadías y la ocupación de agenda que las respalda (0173). El alta es `INSERT ... ON CONFLICT DO NOTHING` sobre el id que manda la pantalla. La base impide que dos ocupaciones vigentes de
 * una habitación se superpongan (exclusión) y que una estadía quede sin sus noches o con otras (control diferido al confirmar): quien inserta una ocupación sobre noches ocupadas recibe esa
 * violación, no una lectura previa. Cada cambio de estado es un `UPDATE` condicionado al estado de partida (0 filas = ya no estaba así, nunca un éxito); no se borra nada.
 */
/** Qué pasó al vincular una estadía con un cliente (0178). */
export type ResultadoDeVincularEstadia = "VINCULADA" | "YA_ESTABA" | "OTRA_PARTE" | "NO_EXISTE";

export interface RepositorioDeEstadias {
  /** `undefined` si ya había una estadía con ese id. */
  insertar(empresa: EmpresaId, alta: AltaDeEstadia): Promise<Estadia | undefined>;
  /** Las noches de la ocupación, `[desde, hasta)`. Una superposición con otra ocupación vigente de la habitación sale como `Superposicion`. */
  ocupar(empresa: EmpresaId, ocupacion: AltaDeOcupacionDeEstadia): Promise<void>;
  porId(empresa: EmpresaId, id: string): Promise<Estadia | null>;
  /** Las estadías de una reserva, por id ascendente. */
  delaReserva(empresa: EmpresaId, reservaId: string): Promise<readonly Estadia[]>;
  /** La estadía tomada `FOR UPDATE`: dos cambios a la vez sobre ella se serializan. */
  bloquear(empresa: EmpresaId, id: string): Promise<Estadia | null>;
  /**
   * Fija el cliente de la estadía (0178), en cualquier estado: `VINCULADA` si no tenía, `YA_ESTABA` si ya era esa misma parte, `OTRA_PARTE` si ya tenía otra (la base no deja pisarla),
   * `NO_EXISTE` si no hay estadía de esa empresa. Lee la estadía `FOR UPDATE` antes de decidir. Una parte de otra empresa o inexistente la rechaza la base (`estadia_parte_fkey`).
   */
  vincularConCliente(
    empresa: EmpresaId,
    id: string,
    parteId: string,
  ): Promise<ResultadoDeVincularEstadia>;
  /**
   * Vacía los datos personales (titular, teléfono, correo, documento y nota) de TODAS las estadías vinculadas a la parte que todavía no se vaciaron, de cualquier estado, y deja
   * `anonimizada_en`. Devuelve cuántas; repetirlo no toca nada (0).
   */
  anonimizarDeLaParte(empresa: EmpresaId, parteId: string, ahora: Date): Promise<number>;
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
  /**
   * Si la empresa tiene una estadía EN_CASA o FINALIZADA que coincida en ALGUNA de las señales válidas de lo escrito (`datos`; una señal inválida no cuenta) (documento tipo y número, teléfono por sus últimos 10 dígitos, correo exacto; DEC-RES-045),
   * salvo `excluirEstadiaId`. Solo lee y no devuelve nada de la estadía encontrada. Sin señales, `false`.
   */
  huespedYaSeAlojo(
    empresa: EmpresaId,
    datos: DatosParaReconocerAlHuesped,
    excluirEstadiaId?: string,
  ): Promise<boolean>;
}
