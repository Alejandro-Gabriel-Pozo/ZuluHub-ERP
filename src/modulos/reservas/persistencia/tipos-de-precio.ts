import type { EmpresaId } from "../../../primitivas/identificadores/marca";

/** Los tipos y el contrato del repositorio del precio pactado (renglones por noche); la implementación con Kysely está en `repositorio-de-precio.ts`. */

export type OrigenDelRenglon = "TARIFA" | "MANUAL" | "PACTADO";

export type TipoDePacto = "PACTAR" | "AJUSTAR" | "QUITAR" | "POR_CAMBIO_DE_ESTADIA";

export type MotivoDeAnulacionDeRenglon =
  "AJUSTE" | "QUITADO" | "REPROGRAMADA" | "SALIDA_ANTICIPADA" | "ESTADIA_CANCELADA" | "NO_SHOW";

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
}>;

export type Renglon = DatosDelRenglon &
  Readonly<{
    id: string;
    /** Con dato, la noche ya está pasada a la cuenta de la estadía. */
    liquidacionId: string | null;
  }>;

/** Los renglones de una estadía son de SOLO INSERCIÓN: lo único que cambia es anularlos (una vez). La base impide dos vigentes iguales y que contradigan a la estadía. */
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
  /** Los renglones VIGENTES de la estadía, por noche, producto y ocupación. */
  vigentes(empresa: EmpresaId, estadiaId: string): Promise<readonly Renglon[]>;
  /** ¿La estadía tiene un renglón (vigente o anulado) con ese id? */
  existe(empresa: EmpresaId, estadiaId: string, renglonId: string): Promise<boolean>;
  /** Anula los renglones vigentes dados; devuelve cuántos anuló (menos = alguno ya no estaba vigente). */
  anular(
    empresa: EmpresaId,
    estadiaId: string,
    renglonIds: readonly string[],
    anulacion: Readonly<{ pactoId: string; motivo: MotivoDeAnulacionDeRenglon }>,
  ): Promise<number>;
  /** La suma de los renglones vigentes (texto decimal, la hace la base); `null` si no hay ninguno. */
  total(empresa: EmpresaId, estadiaId: string): Promise<string | null>;
  /** Vacía `estadia.importe_pactado` de una estadía abierta que pasa a tener renglones. */
  quitarImporteSuelto(empresa: EmpresaId, estadiaId: string): Promise<void>;
}
