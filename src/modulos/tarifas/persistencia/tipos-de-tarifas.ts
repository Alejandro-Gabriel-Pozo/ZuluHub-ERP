import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { PasoDeRedondeo } from "../../../primitivas/dinero/variacion-de-tarifa";
import type {
  ClaveDeOcupacion,
  CobroDeConcepto,
  Cuando,
  RolDeConcepto,
  TipoDeRegla,
} from "../dominio/cotizar";
import type { UnidadDeCobro } from "../dominio/tarifas";

/** Lo que lee y escribe el repositorio de las tarifas (0191): las filas en la forma del módulo, sin la herramienta de acceso a datos. */
export type EstadoDeTarifa = "ACTIVA" | "PAUSADA";

export type Tarifa = Readonly<{
  id: string;
  sucursalId: string;
  nombre: string;
  unidadDeCobro: UnidadDeCobro;
  redondeo: PasoDeRedondeo;
  estado: EstadoDeTarifa;
  version: number;
  /** La compartida a la que pertenece (0237); `null` si es solo de su sucursal. */
  compartidaId: string | null;
}>;

export type Periodo = Readonly<{
  id: string;
  tarifaId: string;
  /** La primera noche. */
  desde: string;
  /** El día siguiente a la última noche. */
  hasta: string;
  vigente: boolean;
}>;

/** Un valor tal como se cargó; `importe` `null` = retirado desde que se cargó. */
export type ValorCargado = Readonly<{
  id: string;
  tarifaId: string;
  periodoId: string;
  categoriaId: string;
  productoId: string;
  clave: ClaveDeOcupacion;
  adultos: number | null;
  /** Solo en la clave `ARMADO`. */
  armadoId: string | null;
  importe: string | null;
}>;

/** Una regla tal como se cargó; `tipo` y `valor` `null` = retirada desde que se cargó. */
export type ReglaCargada = Readonly<{
  id: string;
  tarifaId: string;
  periodoId: string;
  cuando: Cuando;
  diaDeSemana: number | null;
  productoId: string;
  categoriaId: string | null;
  clave: ClaveDeOcupacion | null;
  adultos: number | null;
  armadoId: string | null;
  tipo: TipoDeRegla | null;
  valor: string | null;
}>;

/** Un concepto de la tarifa (0219): qué producto cobra y cómo. No se edita: se quita y se agrega otro. */
export type Concepto = Readonly<{
  id: string;
  tarifaId: string;
  productoId: string;
  rol: RolDeConcepto;
  cobro: CobroDeConcepto;
  incluido: boolean;
  vigente: boolean;
}>;

export type AltaDeConcepto = Omit<Concepto, "vigente"> &
  Readonly<{ sucursalId: string; cargadoEn: Date; cargadoPor: string }>;

export type Feriado = Readonly<{
  id: string;
  sucursalId: string;
  fecha: string;
  nombre: string;
  vigente: boolean;
}>;

export type AltaDeTarifa = Readonly<{
  id: string;
  sucursalId: string;
  nombre: string;
  unidadDeCobro: UnidadDeCobro;
  redondeo: PasoDeRedondeo;
  creadaEn: Date;
  creadaPor: string;
}>;

export type AltaDePeriodo = Readonly<{
  id: string;
  sucursalId: string;
  tarifaId: string;
  desde: string;
  hasta: string;
  cargadoEn: Date;
  cargadoPor: string;
}>;

export type AltaDeValor = ValorCargado & Readonly<{ sucursalId: string; cargadoPor: string }>;
export type AltaDeRegla = ReglaCargada & Readonly<{ sucursalId: string; cargadaPor: string }>;
/** Un retiro que hace el sistema al quitar un concepto: el id lo pone la base. */
export type RetiroDeValor = Omit<AltaDeValor, "id" | "importe">;
export type RetiroDeRegla = Omit<AltaDeRegla, "id" | "tipo" | "valor">;

export type AltaDeFeriado = Readonly<{
  id: string;
  sucursalId: string;
  fecha: string;
  nombre: string;
  cargadoEn: Date;
  cargadoPor: string;
}>;

export type Baja = Readonly<{ por: string; en: Date }>;

export const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Las tarifas y sus partes (0191). Las altas son `INSERT ... ON CONFLICT DO NOTHING` sobre el id que manda la pantalla (la idempotencia). La base impide dos períodos vigentes que se pisan
 * (exclusión) y fija `vigente_desde` de valores y reglas; nada se borra: un período o un feriado se dan de baja UNA vez; un valor o una regla se retiran con una fila nueva. Lo vigente de un
 * valor o una regla es la fila más reciente de su combinación (el patrón de `precio_de_venta`).
 */
export interface RepositorioDeTarifas {
  insertarTarifa(empresa: EmpresaId, alta: AltaDeTarifa): Promise<Tarifa | undefined>;
  /** Los ids de las tarifas de una compartida, por id. */
  miembrosDe(empresa: EmpresaId, compartidaId: string): Promise<readonly string[]>;
  /** `false` si ya había una compartida con ese id. */
  crearCompartida(
    empresa: EmpresaId,
    alta: Readonly<{ id: string; creadaEn: Date; creadaPor: string }>,
  ): Promise<boolean>;
  vincular(empresa: EmpresaId, tarifaIds: readonly string[], compartidaId: string): Promise<void>;
  desvincular(empresa: EmpresaId, tarifaIds: readonly string[]): Promise<void>;
  /** Las copias de la vinculación: el id lo pone la base. */
  copiarPeriodo(empresa: EmpresaId, alta: Omit<AltaDePeriodo, "id">): Promise<string>;
  copiarConceptos(
    empresa: EmpresaId,
    conceptos: readonly Omit<AltaDeConcepto, "id">[],
  ): Promise<readonly string[]>;
  copiarValores(
    empresa: EmpresaId,
    valores: readonly Omit<AltaDeValor, "id">[],
  ): Promise<readonly string[]>;
  copiarReglas(
    empresa: EmpresaId,
    reglas: readonly Omit<AltaDeRegla, "id">[],
  ): Promise<readonly string[]>;
  tarifaPorId(empresa: EmpresaId, id: string): Promise<Tarifa | null>;
  /**
   * La tarifa tomada `FOR NO KEY UPDATE`: toda escritura sobre ella o sus partes se serializa acá. No es `FOR UPDATE` porque ese también frena a quien solo la referencia (un renglón pactado
   * por recepción), y un guardado grande dura minutos.
   * `EN_GUARDADO`: otra escritura la tiene tomada y se agotó la espera; la transacción quedó abortada y solo admite revertirse.
   */
  bloquearTarifa(empresa: EmpresaId, id: string): Promise<Tarifa | null | "EN_GUARDADO">;
  /** `null` si la versión no es la esperada. */
  cambiarTarifa(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    cambio: Readonly<{ nombre?: string; redondeo?: PasoDeRedondeo; estado?: EstadoDeTarifa }>,
  ): Promise<Tarifa | null>;
  /** Sube la versión sin cambiar nada (se cargó un período, un valor o una regla); `null` si la versión no es la esperada. */
  tocarTarifa(empresa: EmpresaId, id: string, versionEsperada: number): Promise<Tarifa | null>;
  listarTarifas(
    empresa: EmpresaId,
    sucursales: readonly string[] | null,
  ): Promise<readonly Tarifa[]>;

  /** `undefined` si ya había un período con ese id. Dos períodos vigentes que se pisan salen como `Superposicion`. */
  insertarPeriodo(empresa: EmpresaId, alta: AltaDePeriodo): Promise<Periodo | undefined>;
  periodoPorId(empresa: EmpresaId, id: string): Promise<Periodo | null>;
  /** `null` si ya estaba dado de baja. */
  darDeBajaPeriodo(empresa: EmpresaId, id: string, baja: Baja): Promise<Periodo | null>;
  periodosDe(
    empresa: EmpresaId,
    tarifaId: string,
    soloVigentes: boolean,
  ): Promise<readonly Periodo[]>;

  valoresPorId(empresa: EmpresaId, ids: readonly string[]): Promise<readonly ValorCargado[]>;
  /** Inserta todas o ninguna (una fila repetida o inválida aborta la transacción). */
  insertarValores(empresa: EmpresaId, altas: readonly AltaDeValor[]): Promise<void>;
  /** El valor vigente de cada combinación de los períodos vigentes de la tarifa, también los retirados (`importe` `null`). */
  valoresVigentes(empresa: EmpresaId, tarifaId: string): Promise<readonly ValorCargado[]>;

  reglaPorId(empresa: EmpresaId, id: string): Promise<ReglaCargada | null>;
  insertarRegla(empresa: EmpresaId, alta: AltaDeRegla): Promise<ReglaCargada | undefined>;
  /** La regla vigente de cada combinación de los períodos vigentes de la tarifa, también las retiradas (`tipo` `null`). */
  reglasVigentes(empresa: EmpresaId, tarifaId: string): Promise<readonly ReglaCargada[]>;

  /** `undefined` si ya había un concepto con ese id. El mismo producto dos veces del mismo lado sale como `Unicidad`. */
  insertarConcepto(empresa: EmpresaId, alta: AltaDeConcepto): Promise<Concepto | undefined>;
  conceptoPorId(empresa: EmpresaId, id: string): Promise<Concepto | null>;
  conceptosVigentes(empresa: EmpresaId, tarifaId: string): Promise<readonly Concepto[]>;
  /** `null` si ya estaba quitado. */
  darDeBajaConcepto(empresa: EmpresaId, id: string, baja: Baja): Promise<Concepto | null>;
  retirarValores(empresa: EmpresaId, retiros: readonly RetiroDeValor[]): Promise<void>;
  retirarReglas(empresa: EmpresaId, retiros: readonly RetiroDeRegla[]): Promise<void>;

  insertarFeriado(empresa: EmpresaId, alta: AltaDeFeriado): Promise<Feriado | undefined>;
  /** El feriado tomado `FOR UPDATE`. */
  bloquearFeriado(empresa: EmpresaId, id: string): Promise<Feriado | null>;
  feriadoPorId(empresa: EmpresaId, id: string): Promise<Feriado | null>;
  /** `null` si ya estaba dado de baja. */
  darDeBajaFeriado(empresa: EmpresaId, id: string, baja: Baja): Promise<Feriado | null>;
  /** Los feriados vigentes de las sucursales dadas (`null` = todas), por fecha. */
  feriadosVigentes(
    empresa: EmpresaId,
    sucursales: readonly string[] | null,
  ): Promise<readonly Feriado[]>;
}
