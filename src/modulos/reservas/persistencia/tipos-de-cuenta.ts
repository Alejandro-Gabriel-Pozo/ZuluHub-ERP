import type { EmpresaId } from "../../../primitivas/identificadores/marca";

/** Los tipos y el contrato del repositorio de la cuenta de la estadía (folio); la implementación con Kysely está en `repositorio-de-cuenta.ts`. */

export type Cuenta = Readonly<{
  id: string;
  sucursalId: string;
  responsableParteId: string;
  estado: "ABIERTO" | "CERRADO";
}>;

export type AltaDeCuenta = Readonly<{
  /** La clave de la apertura; sin ella (al pasar noches) la pone la base. */
  id?: string;
  sucursalId: string;
  responsableParteId: string;
  abiertaPor: string;
  abiertaEn: Date;
}>;

/** La noche no dormida (salida anticipada) va como cargo aparte y no es ocupación. */
export type OrigenDelCargo = "NOCHE_LIQUIDADA" | "NOCHE_NO_DORMIDA" | "CONSUMO";

export type Cargo = Readonly<{
  id: string;
  origen: OrigenDelCargo;
  estadiaId: string;
  /** `null` en un consumo. */
  renglonId: string | null;
  productoId: string | null;
  /** La clave del renglón (`INCLUIDO`: lo que la tarifa trae sin cargo); `null` en un consumo o en un precio a mano. */
  clave: string | null;
  /** La noche del renglón; `null` en un consumo. */
  noche: string | null;
  /** El ticket del bar; `null` en una noche. */
  ticketId: string | null;
  /** Texto decimal en pesos; el inverso lleva el signo menos. */
  importe: string;
  /** La jornada del cargo (la fija la base con el corte de la sucursal). */
  fechaNegocio: string;
  anulaCargoId: string | null;
  anuladoPorId: string | null;
}>;

export type AltaDeCargo = Readonly<{
  sucursalId: string;
  cuentaId: string;
  estadiaId: string;
  renglonId: string | null;
  productoId: string | null;
  ticketId: string | null;
  origen: OrigenDelCargo;
  importe: string;
  cargadoPor: string;
  cargadoEn: Date;
  anulaCargoId: string | null;
}>;

export type AltaDeLiquidacion = Readonly<{
  id?: string;
  sucursalId: string;
  cuentaId: string;
  estadiaId: string;
  huella: string;
  hechaPor: string;
  hechaEn: Date;
}>;

export interface RepositorioDeCuenta {
  /** La cuenta principal de la estadía, o `null`. */
  principalDe(empresa: EmpresaId, estadiaId: string): Promise<Cuenta | null>;
  porId(empresa: EmpresaId, id: string): Promise<Cuenta | null>;
  /** `principalDe` de varias estadías, por estadía; la que no tiene cuenta no figura. */
  principalesDe(
    empresa: EmpresaId,
    estadiaIds: readonly string[],
  ): Promise<ReadonlyMap<string, Cuenta>>;
  /** La cuenta tomada `FOR UPDATE`: cargar y cerrar se serializan sobre ella. */
  bloquear(empresa: EmpresaId, id: string): Promise<Cuenta | null>;
  /** Abre la cuenta y la vincula como principal de la estadía. `undefined` si ya había una cuenta con ese id (de esta empresa o de otra). */
  abrir(empresa: EmpresaId, estadiaId: string, alta: AltaDeCuenta): Promise<Cuenta | undefined>;
  liquidacionPorId(
    empresa: EmpresaId,
    id: string,
  ): Promise<Readonly<{ estadiaId: string; huella: string }> | null>;
  /** `undefined` si ya había una con ese id. */
  insertarLiquidacion(empresa: EmpresaId, alta: AltaDeLiquidacion): Promise<string | undefined>;
  /** Marca los renglones vigentes y sin pasar; devuelve cuántos marcó. */
  marcarRenglones(
    empresa: EmpresaId,
    estadiaId: string,
    renglonIds: readonly string[],
    liquidacionId: string,
  ): Promise<number>;
  insertarCargo(empresa: EmpresaId, alta: AltaDeCargo): Promise<string>;
  /** Anota que un cargo quedó anulado por su inverso; `false` si ya estaba anulado. */
  marcarAnulado(empresa: EmpresaId, cargoId: string, inversoId: string): Promise<boolean>;
  /** El cargo vivo (ni inverso ni anulado) de un renglón. */
  cargoVivoDe(empresa: EmpresaId, renglonId: string): Promise<Cargo | null>;
  /** El cargo vivo (ni inverso ni anulado) de un ticket del bar. */
  cargoVivoDeTicket(
    empresa: EmpresaId,
    ticketId: string,
  ): Promise<(Cargo & Readonly<{ cuentaId: string }>) | null>;
  /** Si la estadía permite cargar consumos a la habitación; `null` si no existe en la empresa. */
  permiteConsumos(empresa: EmpresaId, estadiaId: string): Promise<boolean | null>;
  /** Cambia si la estadía permite consumos; la estadía ya está tomada por quien llama. */
  fijarPermisoDeConsumos(empresa: EmpresaId, estadiaId: string, permite: boolean): Promise<void>;
  /** Todos los cargos de la cuenta, con sus inversos: primero las noches, después los consumos, por momento. */
  cargos(empresa: EmpresaId, cuentaId: string): Promise<readonly Cargo[]>;
  /** La suma de los cargos (texto decimal, la hace la base). */
  sumaDeLosCargos(empresa: EmpresaId, cuentaId: string): Promise<string>;
  /** `sumaDeLosCargos` de varias cuentas, por cuenta; la que no tiene cargos no figura. */
  sumasDeLosCargos(
    empresa: EmpresaId,
    cuentaIds: readonly string[],
  ): Promise<ReadonlyMap<string, string>>;
}
