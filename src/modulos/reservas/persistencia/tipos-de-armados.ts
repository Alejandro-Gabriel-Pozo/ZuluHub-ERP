import type { EmpresaId } from "../../../primitivas/identificadores/marca";

/** Los tipos y el contrato del repositorio de armados y camas (0175); la implementación con Kysely está en `repositorio-de-armados.ts`. */

export type Armado = Readonly<{
  id: string;
  nombre: string;
  /** Las plazas no cambian nunca: cambiarlas es crear otro armado. */
  plazas: number;
  orden: number;
  activo: boolean;
  version: number;
}>;

export type Cama = Readonly<{
  id: string;
  nombre: string;
  descripcion: string;
  orden: number;
  activa: boolean;
  version: number;
}>;

/** Una cama que ofrece un armado (con id propio y estable). */
export type CamaDelArmado = Readonly<{
  id: string;
  armadoId: string;
  camaId: string;
  orden: number;
  activa: boolean;
  version: number;
}>;

/** Un armado que admite una habitación. */
export type ArmadoDeLaHabitacion = Readonly<{
  id: string;
  sucursalId: string;
  habitacionId: string;
  armadoId: string;
  activa: boolean;
  version: number;
}>;

export type AltaDeArmado = Readonly<{
  id: string;
  nombre: string;
  plazas: number;
  orden: number;
  creadoPor: string;
  dadoDeAltaEn: Date;
}>;

export type AltaDeCama = Readonly<{
  id: string;
  nombre: string;
  descripcion: string;
  orden: number;
  creadaPor: string;
  dadaDeAltaEn: Date;
}>;

/**
 * Los armados, las camas, qué camas ofrece cada armado y qué armados admite cada habitación (0175). Los altas son `INSERT ... ON CONFLICT DO NOTHING` sobre las únicas de la base (el id que
 * manda la pantalla y el nombre sin distinguir mayúsculas): dos altas a la vez dejan UNA fila y quien pierde no recibe nada. Nada se borra: se desactiva. Editar y activar escriben con la
 * versión esperada; la versión y la hora las fija la base.
 */
export interface RepositorioDeArmados {
  /** `undefined` si ya había un armado con ese id o con ese nombre (sin distinguir mayúsculas). */
  insertarArmado(empresa: EmpresaId, alta: AltaDeArmado): Promise<Armado | undefined>;
  armadoPorId(empresa: EmpresaId, id: string): Promise<Armado | null>;
  /** El armado tomado `FOR UPDATE`. */
  bloquearArmado(empresa: EmpresaId, id: string): Promise<Armado | null>;
  /** `null` si la versión ya no es la esperada. Un nombre ya usado por otro armado sale como violación de la única. */
  cambiarArmado(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    cambio: Readonly<{ nombre?: string; orden?: number; activo?: boolean }>,
  ): Promise<Armado | null>;
  listarArmados(empresa: EmpresaId, incluirInactivos: boolean): Promise<readonly Armado[]>;

  insertarCama(empresa: EmpresaId, alta: AltaDeCama): Promise<Cama | undefined>;
  camaPorId(empresa: EmpresaId, id: string): Promise<Cama | null>;
  bloquearCama(empresa: EmpresaId, id: string): Promise<Cama | null>;
  cambiarCama(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    cambio: Readonly<{ nombre?: string; descripcion?: string; orden?: number; activa?: boolean }>,
  ): Promise<Cama | null>;
  listarCamas(empresa: EmpresaId, incluirInactivas: boolean): Promise<readonly Cama[]>;

  /** Las camas que ofrece cada armado (todas las filas, activas o no), por orden. */
  camasDeLosArmados(empresa: EmpresaId): Promise<readonly CamaDelArmado[]>;
  camaDelArmado(
    empresa: EmpresaId,
    armadoId: string,
    camaId: string,
  ): Promise<CamaDelArmado | null>;
  /** `undefined` si el armado ya ofrecía esa cama (activa o no). */
  insertarCamaDelArmado(
    empresa: EmpresaId,
    alta: Readonly<{
      armadoId: string;
      camaId: string;
      orden: number;
      creadaPor: string;
      dadaDeAltaEn: Date;
    }>,
  ): Promise<CamaDelArmado | undefined>;
  cambiarCamaDelArmado(
    empresa: EmpresaId,
    armadoId: string,
    camaId: string,
    activa: boolean,
  ): Promise<CamaDelArmado | null>;

  /** Lo que admite cada habitación de las sucursales dadas (`null` = todas), activo o no. */
  armadosDeLasHabitaciones(
    empresa: EmpresaId,
    sucursales: readonly string[] | null,
  ): Promise<readonly ArmadoDeLaHabitacion[]>;
  /** La fila tomada `FOR UPDATE`: dejar de admitir un armado y cargar una estadía con él a la vez se serializan. */
  bloquearArmadoDeLaHabitacion(
    empresa: EmpresaId,
    habitacionId: string,
    armadoId: string,
  ): Promise<ArmadoDeLaHabitacion | null>;
  /** `undefined` si la habitación ya admitía ese armado (activo o no). */
  insertarArmadoDeLaHabitacion(
    empresa: EmpresaId,
    alta: Readonly<{
      sucursalId: string;
      habitacionId: string;
      armadoId: string;
      creadaPor: string;
      dadaDeAltaEn: Date;
    }>,
  ): Promise<ArmadoDeLaHabitacion | undefined>;
  cambiarArmadoDeLaHabitacion(
    empresa: EmpresaId,
    habitacionId: string,
    armadoId: string,
    activa: boolean,
  ): Promise<ArmadoDeLaHabitacion | null>;
  /** Cuántas estadías abiertas (confirmadas o en casa) con ese armado ocupan hoy esa habitación en alguna noche vigente. */
  estadiasAbiertasConElArmado(
    empresa: EmpresaId,
    habitacionId: string,
    armadoId: string,
  ): Promise<number>;
}
