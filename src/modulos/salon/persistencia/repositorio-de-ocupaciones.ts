import type { Kysely } from "kysely";
import {
  personaId,
  sucursalId,
  type EmpresaId,
  type PersonaId,
  type SucursalId,
} from "../../../primitivas/identificadores/marca";
import { esUuid } from "../../ventas/publico";
import type { SalonDb } from "./esquema";

/**
 * La ocupación de la cuenta de una mesa (0128): cuántos comensales se sentaron y con cuántas sillas. `sillas` es la foto de las sillas con que se abrió (o la suma que corrigió quien unió
 * mesas); nula si la mesa no las tenía cargadas. `excede` la calcula la base (más comensales que sillas): avisa y se registra, no bloquea.
 */
export type OcupacionDeMesa = Readonly<{
  cuentaId: string;
  sucursalId: SucursalId;
  mesaId: string;
  comensales: number;
  sillas: number | null;
  excede: boolean;
  registradaPor: PersonaId;
  registradaEn: Date;
  actualizadaPor: PersonaId;
  actualizadaEn: Date;
  version: number;
}>;

export type AltaDeOcupacion = Readonly<{
  cuentaId: string;
  sucursalId: SucursalId;
  mesaId: string;
  comensales: number;
  sillas: number | null;
  registradaPor: PersonaId;
  registradaEn: Date;
}>;

export type CambioDeOcupacion = Readonly<{
  mesaId: string;
  comensales: number;
  sillas: number | null;
  actualizadaPor: PersonaId;
  actualizadaEn: Date;
}>;

/**
 * Persistencia de la ocupación de las mesas. Todo corre dentro de la transacción del caso de uso y filtra SIEMPRE por la empresa (la RLS lo repite). Una fila por cuenta; no se borra.
 * Un id que no es un uuid no puede ser el de nada: «no existe».
 */
export interface RepositorioDeOcupaciones {
  /** `INSERT … ON CONFLICT DO NOTHING` por cuenta; `true` si la insertó (el primero que llega manda). */
  insertar(empresa: EmpresaId, alta: AltaDeOcupacion): Promise<boolean>;
  obtener(empresa: EmpresaId, cuentaId: string): Promise<OcupacionDeMesa | null>;
  /** Varias cuentas en UNA lectura (para el mapa y la capacidad). */
  obtenerVarias(empresa: EmpresaId, cuentaIds: readonly string[]): Promise<OcupacionDeMesa[]>;
  /** Cambia la fila SI su versión es la esperada (optimistic locking); `false` si otro la cambió antes. */
  cambiar(
    empresa: EmpresaId,
    cuentaId: string,
    cambio: CambioDeOcupacion,
    versionEsperada: number,
  ): Promise<boolean>;
}

type FilaDeOcupacion = Readonly<{
  cuenta_id: string;
  sucursal_id: string;
  mesa_id: string;
  comensales: number;
  sillas: number | null;
  excede: boolean;
  registrada_por: string;
  registrada_en: Date;
  actualizada_por: string;
  actualizada_en: Date;
  version: number;
}>;

const aOcupacion = (f: FilaDeOcupacion): OcupacionDeMesa => ({
  cuentaId: f.cuenta_id,
  sucursalId: sucursalId(f.sucursal_id),
  mesaId: f.mesa_id,
  comensales: f.comensales,
  sillas: f.sillas,
  excede: f.excede,
  registradaPor: personaId(f.registrada_por),
  registradaEn: f.registrada_en,
  actualizadaPor: personaId(f.actualizada_por),
  actualizadaEn: f.actualizada_en,
  version: f.version,
});

export function crearRepositorioDeOcupaciones(db: Kysely<SalonDb>): RepositorioDeOcupaciones {
  const seleccionar = () =>
    db
      .selectFrom("ocupacion_de_mesa")
      .select([
        "cuenta_id",
        "sucursal_id",
        "mesa_id",
        "comensales",
        "sillas",
        "excede",
        "registrada_por",
        "registrada_en",
        "actualizada_por",
        "actualizada_en",
        "version",
      ]);
  return {
    async insertar(empresa, alta) {
      const fila = await db
        .insertInto("ocupacion_de_mesa")
        .values({
          empresa_id: empresa,
          cuenta_id: alta.cuentaId,
          sucursal_id: alta.sucursalId,
          mesa_id: alta.mesaId,
          comensales: alta.comensales,
          sillas: alta.sillas,
          registrada_por: alta.registradaPor,
          registrada_en: alta.registradaEn,
          actualizada_por: alta.registradaPor,
          actualizada_en: alta.registradaEn,
        })
        .onConflict((oc) => oc.columns(["empresa_id", "cuenta_id"]).doNothing())
        .returning("cuenta_id")
        .executeTakeFirst();
      return fila !== undefined;
    },

    async obtener(empresa, cuentaId) {
      if (!esUuid(cuentaId)) return null;
      const fila = await seleccionar()
        .where("empresa_id", "=", empresa)
        .where("cuenta_id", "=", cuentaId)
        .executeTakeFirst();
      return fila === undefined ? null : aOcupacion(fila);
    },

    async obtenerVarias(empresa, cuentaIds) {
      const validos = cuentaIds.filter(esUuid);
      if (validos.length === 0) return [];
      const filas = await seleccionar()
        .where("empresa_id", "=", empresa)
        .where("cuenta_id", "in", validos)
        .execute();
      return filas.map(aOcupacion);
    },

    async cambiar(empresa, cuentaId, cambio, versionEsperada) {
      if (!esUuid(cuentaId)) return false;
      const r = await db
        .updateTable("ocupacion_de_mesa")
        .set({
          mesa_id: cambio.mesaId,
          comensales: cambio.comensales,
          sillas: cambio.sillas,
          actualizada_por: cambio.actualizadaPor,
          actualizada_en: cambio.actualizadaEn,
        })
        .where("empresa_id", "=", empresa)
        .where("cuenta_id", "=", cuentaId)
        .where("version", "=", versionEsperada)
        .executeTakeFirst();
      return r.numUpdatedRows === 1n;
    },
  };
}
