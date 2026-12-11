import { sql, type Kysely } from "kysely";
import {
  personaId,
  sucursalId,
  type EmpresaId,
  type PersonaId,
  type SucursalId,
} from "../../../primitivas/identificadores/marca";
import { insertarIdempotente } from "../../catalogo/publico";
import { esUuid } from "../../ventas/publico";
import type { CasillaDeMesa } from "../dominio/celdas";
import type { TipoDeFigura } from "../dominio/figuras";
import type { SalonDb } from "./esquema";

/** Una figura del plano tal como está guardada (0172). */
export type FiguraDeSalon = Readonly<{
  id: string;
  sucursalId: SucursalId;
  tipo: TipoDeFigura;
  columna: number;
  fila: number;
  ancho: number;
  alto: number;
  activa: boolean;
  creadaPor: PersonaId;
  creadaEn: Date;
  version: number;
}>;

export type AltaDeFigura = Readonly<{
  id: string;
  sucursalId: SucursalId;
  tipo: TipoDeFigura;
  columna: number;
  fila: number;
  ancho: number;
  alto: number;
  creadaPor: PersonaId;
  creadaEn: Date;
}>;

export type CambioDeFigura = Readonly<{
  columna: number;
  fila: number;
  ancho: number;
  alto: number;
}>;

/**
 * Persistencia de las figuras del plano y sus casillas (0172). Todo corre dentro de la transacción del caso de uso, filtra SIEMPRE por la empresa (y la RLS lo repite) y no usa caché. Un id que no es un uuid
 * no puede ser el de nada: «no existe». Nada se borra: una figura se desactiva y sus casillas quedan inactivas.
 */
export interface RepositorioDeFiguras {
  /** Toma el bloqueo de transacción del plano de la sucursal (el MISMO de los disparadores de 0172, `plano_clave_de_bloqueo`): un guardado completo se serializa entero. Espera si otro lo tiene; se suelta al terminar la transacción. */
  bloquearElPlano(empresa: EmpresaId, sucursal: SucursalId): Promise<void>;
  /** `INSERT … ON CONFLICT DO NOTHING` por id; `true` si la insertó. */
  insertar(empresa: EmpresaId, alta: AltaDeFigura): Promise<boolean>;
  obtenerVarias(empresa: EmpresaId, ids: readonly string[]): Promise<FiguraDeSalon[]>;
  /** Las figuras ACTIVAS de la sucursal, en un orden estable (por columna, fila e id). */
  listarActivas(empresa: EmpresaId, sucursal: SucursalId): Promise<FiguraDeSalon[]>;
  /** Cambia posición y tamaño SI su versión es la esperada (optimistic locking) y la figura está activa; `false` si otro la cambió antes. */
  cambiar(
    empresa: EmpresaId,
    id: string,
    cambio: CambioDeFigura,
    versionEsperada: number,
  ): Promise<boolean>;
  /** Desactiva SI su versión es la esperada; `false` si otro la cambió antes. */
  desactivar(empresa: EmpresaId, id: string, versionEsperada: number): Promise<boolean>;
  /** Marca como inactivas las casillas de la figura (nunca se borran). */
  liberarCasillas(empresa: EmpresaId, sucursal: SucursalId, figuraId: string): Promise<void>;
  /** Activa estas casillas para la figura (inserta la que no existía, reactiva la que sí). La única parcial y el cruce con las mesas, en la base, impiden que se pisen. */
  ocuparCasillas(
    empresa: EmpresaId,
    sucursal: SucursalId,
    figuraId: string,
    casillas: readonly CasillaDeMesa[],
  ): Promise<void>;
}

type FilaDeFigura = Readonly<{
  id: string;
  sucursal_id: string;
  tipo: string;
  columna: number;
  fila: number;
  ancho: number;
  alto: number;
  activa: boolean;
  creada_por: string;
  creada_en: Date;
  version: number;
}>;

const aFigura = (f: FilaDeFigura): FiguraDeSalon => ({
  id: f.id,
  sucursalId: sucursalId(f.sucursal_id),
  tipo: f.tipo as TipoDeFigura,
  columna: f.columna,
  fila: f.fila,
  ancho: f.ancho,
  alto: f.alto,
  activa: f.activa,
  creadaPor: personaId(f.creada_por),
  creadaEn: f.creada_en,
  version: f.version,
});

export function crearRepositorioDeFiguras(db: Kysely<SalonDb>): RepositorioDeFiguras {
  const seleccionar = () =>
    db
      .selectFrom("figura_de_salon")
      .select([
        "id",
        "sucursal_id",
        "tipo",
        "columna",
        "fila",
        "ancho",
        "alto",
        "activa",
        "creada_por",
        "creada_en",
        "version",
      ]);
  return {
    async bloquearElPlano(empresa, sucursal) {
      await sql`select pg_advisory_xact_lock(public.plano_clave_de_bloqueo(${empresa}::uuid, ${sucursal}::uuid))`.execute(
        db,
      );
    },

    async insertar(empresa, alta) {
      const armar = () =>
        db.insertInto("figura_de_salon").values({
          id: alta.id,
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          tipo: alta.tipo,
          columna: alta.columna,
          fila: alta.fila,
          ancho: alta.ancho,
          alto: alta.alto,
          creada_por: alta.creadaPor,
          creada_en: alta.creadaEn,
        });
      const fila = await insertarIdempotente(
        () =>
          armar()
            .onConflict((oc) => oc.column("id").doNothing())
            .returning("id")
            .executeTakeFirst(),
        async () =>
          (await db
            .selectFrom("figura_de_salon")
            .select("id")
            .where("empresa_id", "=", empresa)
            .where("id", "=", alta.id)
            .executeTakeFirst()) !== undefined,
        () => armar().returning("id").executeTakeFirstOrThrow(),
      );
      return fila !== undefined;
    },

    async obtenerVarias(empresa, ids) {
      const validos = ids.filter(esUuid);
      if (validos.length === 0) return [];
      const filas = await seleccionar()
        .where("empresa_id", "=", empresa)
        .where("id", "in", validos)
        .execute();
      return filas.map(aFigura);
    },

    async listarActivas(empresa, sucursal) {
      const filas = await seleccionar()
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", sucursal)
        .where("activa", "=", true)
        .orderBy("columna")
        .orderBy("fila")
        .orderBy("id")
        .execute();
      return filas.map(aFigura);
    },

    async cambiar(empresa, id, cambio, versionEsperada) {
      if (!esUuid(id)) return false;
      const r = await db
        .updateTable("figura_de_salon")
        .set({ columna: cambio.columna, fila: cambio.fila, ancho: cambio.ancho, alto: cambio.alto })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("version", "=", versionEsperada)
        .where("activa", "=", true)
        .executeTakeFirst();
      return r.numUpdatedRows === 1n;
    },

    async desactivar(empresa, id, versionEsperada) {
      if (!esUuid(id)) return false;
      const r = await db
        .updateTable("figura_de_salon")
        .set({ activa: false })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("version", "=", versionEsperada)
        .where("activa", "=", true)
        .executeTakeFirst();
      return r.numUpdatedRows === 1n;
    },

    async liberarCasillas(empresa, sucursal, figuraId) {
      await db
        .updateTable("figura_celda")
        .set({ activa: false })
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", sucursal)
        .where("figura_id", "=", figuraId)
        .where("activa", "=", true)
        .execute();
    },

    async ocuparCasillas(empresa, sucursal, figuraId, casillas) {
      if (casillas.length === 0) return;
      // Las que la figura ya tuvo (inactivas) se reactivan; las demás se insertan. Nunca se pisa nada en silencio.
      const clave = (c: CasillaDeMesa) => `${String(c.columna)},${String(c.fila)}`;
      const quiere = new Set(casillas.map(clave));
      const previas = await db
        .selectFrom("figura_celda")
        .select(["columna", "fila"])
        .where("empresa_id", "=", empresa)
        .where("figura_id", "=", figuraId)
        .execute();
      const existentes = new Set(previas.map(clave));
      for (const c of previas.filter((p) => quiere.has(clave(p)))) {
        await db
          .updateTable("figura_celda")
          .set({ activa: true })
          .where("empresa_id", "=", empresa)
          .where("figura_id", "=", figuraId)
          .where("columna", "=", c.columna)
          .where("fila", "=", c.fila)
          .execute();
      }
      const nuevas = casillas.filter((c) => !existentes.has(clave(c)));
      if (nuevas.length === 0) return;
      await db
        .insertInto("figura_celda")
        .values(
          nuevas.map((c) => ({
            empresa_id: empresa,
            sucursal_id: sucursal,
            figura_id: figuraId,
            columna: c.columna,
            fila: c.fila,
          })),
        )
        .execute();
    },
  };
}
