import type { EmpresaId } from "../../../primitivas/identificadores/marca";

/** Los tipos y el contrato del repositorio del precio pactado (renglones por noche); la implementación con Kysely está en `repositorio-de-precio.ts`. */

export type OrigenDelRenglon = "TARIFA" | "MANUAL" | "PACTADO";

export type TipoDePacto =
  "PACTAR" | "AJUSTAR" | "QUITAR" | "NOCHES_NO_DORMIDAS" | "POR_CAMBIO_DE_ESTADIA";

export type MotivoDeAnulacionDeRenglon =
  "AJUSTE" | "QUITADO" | "REPROGRAMADA" | "ESTADIA_CANCELADA" | "NO_SHOW";

export type Pacto = Readonly<{ id: string; estadiaId: string; tipo: TipoDePacto; huella: string }>;

export type AltaDePacto = Readonly<{
  /** La clave de idempotencia que manda la pantalla; sin ella (cambios de la estadía) la pone la base. */
  id?: string;
  sucursalId: string;
  estadiaId: string;
  tipo: TipoDePacto;
  huella: string;
  motivo: string | null;
  hechoPor: string;
  hechoEn: Date;
}>;

export type DatosDelRenglon = Readonly<{
  noche: string;
  productoId: string;
  clave: string | null;
  cantidad: number;
  /** El total del renglón: texto decimal en pesos. */
  importe: string;
  origen: OrigenDelRenglon;
  tarifaId: string | null;
  valorId: string | null;
  origenDelPrecio: string | null;
  motivoDeCortesia: string | null;
  /** El pacto que la marcó como no dormida (se cobra igual, no es ocupación); `null` en una noche dormida o por dormir. */
  noDormidaPorPactoId: string | null;
  /** El tipo de habitación que se vendió esa noche (DEC-RES-132); `null` en las noches anteriores a que se guardara. */
  tipoVendidoId: string | null;
}>;

export type Renglon = DatosDelRenglon &
  Readonly<{
    id: string;
    /** Con dato, la noche ya está pasada a la cuenta de la estadía. */
    liquidacionId: string | null;
  }>;

export type Cortesia = Readonly<{
  /** La jornada en que se otorgó (con el corte de la sucursal). */
  dia: string;
  personaId: string;
  sucursalId: string;
  estadiaId: string;
  noche: string;
  motivo: string;
  /** `false` si después se ajustó, se quitó o la estadía se cayó. */
  vigente: boolean;
}>;

/** Los renglones de una estadía son de SOLO INSERCIÓN: lo único que cambia es anularlos (una vez). La base impide dos vigentes iguales y que contradigan a la estadía. */
export type EstadiaSinPrecio = Readonly<{
  estadiaId: string;
  reservaId: string;
  habitacion: string;
  titular: string;
  entrada: string;
  salida: string;
}>;

export interface RepositorioDePrecio {
  pactoPorId(empresa: EmpresaId, id: string): Promise<Pacto | null>;
  /** `undefined` si ya había un pacto con ese id (de esta empresa o de otra: no se distingue). */
  insertarPacto(empresa: EmpresaId, alta: AltaDePacto): Promise<string | undefined>;
  insertarRenglones(
    empresa: EmpresaId,
    estadia: Readonly<{ id: string; sucursalId: string }>,
    pactoId: string,
    renglones: readonly DatosDelRenglon[],
  ): Promise<readonly Renglon[]>;
  /** Los que anuló, con ese motivo, el pacto hecho en ese instante (al cancelar o marcar el «no vino»). */
  anuladosAl(
    empresa: EmpresaId,
    estadiaId: string,
    en: Date,
    motivo: MotivoDeAnulacionDeRenglon,
  ): Promise<readonly Renglon[]>;
  /** Los renglones VIGENTES de la estadía, por noche, producto y ocupación. */
  vigentes(empresa: EmpresaId, estadiaId: string): Promise<readonly Renglon[]>;
  /** `vigentes` de varias estadías en una lectura, por estadía y en el mismo orden. */
  vigentesDe(
    empresa: EmpresaId,
    estadiaIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly Renglon[]>>;
  /** ¿La estadía tiene un renglón (vigente o anulado) con ese id? */
  existe(empresa: EmpresaId, estadiaId: string, renglonId: string): Promise<boolean>;
  /** Anula los renglones vigentes dados; devuelve cuántos anuló (menos = alguno ya no estaba vigente). */
  anular(
    empresa: EmpresaId,
    estadiaId: string,
    renglonIds: readonly string[],
    anulacion: Readonly<{ pactoId: string; motivo: MotivoDeAnulacionDeRenglon }>,
  ): Promise<number>;
  /** Marca como no dormidos los renglones vigentes sin marca; devuelve cuántos marcó. */
  marcarNoDormidas(
    empresa: EmpresaId,
    estadiaId: string,
    renglonIds: readonly string[],
    pactoId: string,
  ): Promise<number>;
  /** El producto del último concepto cobrable que tuvo la estadía y ya se anuló (ni incluido ni menor incluido); `null` si no hubo. */
  productoAnulado(empresa: EmpresaId, estadiaId: string): Promise<string | null>;
  /** Todos los productos que alguna vez tuvo cargados la estadía, vigentes o anulados. */
  productosQueTuvo(empresa: EmpresaId, estadiaId: string): Promise<readonly string[]>;
  /** Las estadías abiertas de la sucursal con alguna noche sin precio (y sin importe suelto), por fecha de entrada. */
  estadiasSinPrecio(empresa: EmpresaId, sucursalId: string): Promise<readonly EstadiaSinPrecio[]>;
  /** Las noches sin cargo otorgadas (a mano o por ajuste) en las sucursales dadas entre dos jornadas, con quién y cuándo. */
  cortesias(
    empresa: EmpresaId,
    sucursales: readonly string[] | null,
    desde: string,
    hasta: string,
  ): Promise<readonly Cortesia[]>;
  /** La suma de los renglones vigentes (texto decimal, la hace la base); `null` si no hay ninguno. */
  total(empresa: EmpresaId, estadiaId: string): Promise<string | null>;
  /**
   * La suma de los renglones vigentes de cada noche de la estadía (texto decimal), en orden; `null` en una noche sin renglones. `regalable`: la noche no tiene precio o cobra algo (la compara la
   * base: la pantalla no hace cuentas con el importe).
   */
  totalPorNoche(
    empresaId: string,
    estadia: Readonly<{ id: string; entrada: string; salida: string }>,
  ): Promise<readonly Readonly<{ noche: string; total: string | null; regalable: boolean }>[]>;
  /** Vacía `estadia.importe_pactado` de una estadía abierta que pasa a tener renglones. */
  quitarImporteSuelto(empresa: EmpresaId, estadiaId: string): Promise<void>;
}
