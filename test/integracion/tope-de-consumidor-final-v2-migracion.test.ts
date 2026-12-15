import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { topeVigente, type VersionDelTope } from "../../src/modulos/fiscal/publico";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte } from "./entorno";

/**
 * Migración 0155 (PR-VFCP-TOPE-V2, DEC-FIS-002): la versión 2 del tope de consumidor final (RG 5866/2026 art. 1 inc. f, desde el 01/07/2026, el mismo monto). La v1 no se toca (solo inserción): hasta el
 * 30/06/2026 rige la v1 y desde el 01/07/2026 la v2; sin tope el emisor sigue cerrando (falla cerrado); la migración repetida no duplica; la reversión frena con cargas de una persona y, sin ellas, borra la v2 sembrada y restaura la restricción.
 * Base propia: se borran filas con el rol dueño (apagando los disparadores solo acá) para armar los casos que la tabla de solo inserción no deja armar de otra forma.
 */

const base = inject("baseDePruebas");
const CARPETA = join(import.meta.dirname, "../../migraciones");
const MIGRACION = "0155_tope_de_consumidor_final_v2.sql";
const REVERSION = "reversiones/0155_revertir_tope_de_consumidor_final_v2.sql";

const fecha = (texto: string): FechaCivil => {
  const f = fechaCivilDesdeTexto(texto);
  if (!f.ok) throw new Error(`fecha inválida: ${texto}`);
  return f.valor;
};

describe.skipIf(base === null)("migración 0155: tope de consumidor final, versión 2", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  const versiones = async (): Promise<readonly VersionDelTope[]> =>
    (
      await dueno.query<{
        numero: number;
        importe: string;
        desde: string;
        anula: number | null;
      }>(
        `select numero, importe_en_centavos::text as importe, to_char(vigente_desde, 'YYYY-MM-DD') as desde, anula_a as anula
           from tope_de_consumidor_final order by numero`,
      )
    ).rows.map((f) => ({
      numero: f.numero,
      importeEnCentavos: BigInt(f.importe),
      moneda: "ARS" as const,
      vigenteDesde: fecha(f.desde),
      anulaA: f.anula,
    }));

  const correr = async (cliente: pg.Client, texto: string): Promise<string | null> => {
    try {
      await cliente.query(`begin; ${texto}; commit;`);
      return null;
    } catch (e) {
      await cliente.query("rollback");
      return (e as { message: string }).message;
    }
  };

  it("queda la v1 intacta y la v2 sembrada: $ 10.000.000, ARS, desde el 01/07/2026, «RG 5866/2026 art. 1 inc. f», sin persona", async () => {
    const filas = (
      await dueno.query<Record<string, unknown>>(
        `select numero, importe_en_centavos::text as importe, moneda, to_char(vigente_desde, 'YYYY-MM-DD') as desde, norma, cargado_por, motivo, anula_a
           from tope_de_consumidor_final order by numero`,
      )
    ).rows;
    expect(filas).toEqual([
      {
        numero: 1,
        importe: "1000000000",
        moneda: "ARS",
        desde: "2025-05-29",
        norma: "RG 5700/2025",
        cargado_por: null,
        motivo: null,
        anula_a: null,
      },
      {
        numero: 2,
        importe: "1000000000",
        moneda: "ARS",
        desde: "2026-07-01",
        norma: "RG 5866/2026 art. 1 inc. f",
        cargado_por: null,
        motivo: null,
        anula_a: null,
      },
    ]);
  });

  it("el 30/06/2026 resuelve a la v1 y el 01/07/2026 a la v2; antes del 29/05/2025 no hay tope (el emisor falla cerrado)", async () => {
    const todas = await versiones();
    expect(topeVigente(todas, fecha("2026-06-30"))?.numero).toBe(1);
    expect(topeVigente(todas, fecha("2026-07-01"))?.numero).toBe(2);
    expect(topeVigente(todas, fecha("2026-12-08"))?.numero).toBe(2);
    expect(topeVigente(todas, fecha("2025-05-29"))?.numero).toBe(1);
    expect(topeVigente(todas, fecha("2025-05-28"))).toBeNull();
  });

  it("anulada la v2 desde la consola (fila espejo), la v1 vuelve a regir", async () => {
    const aparte = await crearBaseAparte(base!);
    const c = new pg.Client({ connectionString: aparte.base.dueno });
    await c.connect();
    try {
      await c.query(
        `insert into tope_de_consumidor_final (numero, importe_en_centavos, moneda, vigente_desde, norma, cargado_por, motivo, anula_a)
         values (3, 1000000000, 'ARS', '2026-07-01', 'RG 5866/2026 art. 1 inc. f', 'admin', 'Se anula la v2', 2)`,
      );
      const filas = (
        await c.query<{ numero: number; importe: string; desde: string; anula: number | null }>(
          `select numero, importe_en_centavos::text as importe, to_char(vigente_desde, 'YYYY-MM-DD') as desde, anula_a as anula
             from tope_de_consumidor_final order by numero`,
        )
      ).rows.map((f) => ({
        numero: f.numero,
        importeEnCentavos: BigInt(f.importe),
        moneda: "ARS" as const,
        vigenteDesde: fecha(f.desde),
        anulaA: f.anula,
      }));
      expect(topeVigente(filas, fecha("2026-12-08"))?.numero).toBe(1);
    } finally {
      await c.end();
      await aparte.destruir();
    }
  });

  it("repetir la migración no agrega otra versión ni cambia las que hay", async () => {
    const antes = await versiones();
    const sql = await readFile(join(CARPETA, MIGRACION), "utf8");
    expect(await correr(dueno, sql)).toBeNull();
    expect(await correr(dueno, sql)).toBeNull();
    expect(await versiones()).toEqual(antes);
  });

  it("sin versión 1 no siembra nada: el emisor no encuentra tope y sigue cerrando", async () => {
    const aparte = await crearBaseAparte(base!);
    const c = new pg.Client({ connectionString: aparte.base.dueno });
    await c.connect();
    try {
      // Solo en esta base de prueba: se apagan los disparadores de solo inserción para dejar la tabla vacía.
      await c.query(
        `alter table tope_de_consumidor_final disable trigger user;
         delete from tope_de_consumidor_final;
         alter table tope_de_consumidor_final enable trigger user`,
      );
      const sql = await readFile(join(CARPETA, MIGRACION), "utf8");
      expect(await correr(c, sql)).toBeNull();
      const n = await c.query<{ n: string }>(
        "select count(*)::text as n from tope_de_consumidor_final",
      );
      expect(n.rows[0]?.n).toBe("0");
      expect(topeVigente([], fecha("2026-12-08"))).toBeNull();
    } finally {
      await c.end();
      await aparte.destruir();
    }
  });

  it("solo los números 1 y 2 pueden no tener quién ni motivo: la 3 sin persona se rechaza", async () => {
    await expect(
      dueno.query(
        `insert into tope_de_consumidor_final (numero, importe_en_centavos, moneda, vigente_desde, norma)
         values (3, 100, 'ARS', '2999-01-01', 'RG 1/2026')`,
      ),
    ).rejects.toThrow(/origen_ck/);
  });

  it("la reversión frena con cargas de una persona y no cambia nada; sin ellas borra la v2 sembrada, restaura la restricción, se repite y quita su fila del registro", async () => {
    const aparte = await crearBaseAparte(base!);
    const c = new pg.Client({ connectionString: aparte.base.dueno });
    await c.connect();
    try {
      const reversion = await readFile(join(CARPETA, REVERSION), "utf8");
      const definicion = async (): Promise<string> =>
        (
          await c.query<{ d: string }>(
            "select pg_get_constraintdef(oid) as d from pg_constraint where conrelid = 'tope_de_consumidor_final'::regclass and conname = 'tope_de_consumidor_final_origen_ck'",
          )
        ).rows[0]?.d ?? "";
      const registrada = async (): Promise<number | null> =>
        (await c.query("select 1 from migracion where nombre = $1", [MIGRACION])).rowCount;
      const numeros = async (): Promise<number[]> =>
        (
          await c.query<{ numero: number }>(
            "select numero from tope_de_consumidor_final order by numero",
          )
        ).rows.map((f) => f.numero);

      const antes = await definicion();
      expect(antes).toMatch(/ARRAY\[1, 2\]/);
      // Con una anulación de una persona (anula la v2): frena, no borra nada y no toca la restricción.
      await c.query(
        `insert into tope_de_consumidor_final (numero, importe_en_centavos, moneda, vigente_desde, norma, cargado_por, motivo, anula_a)
         values (3, 1000000000, 'ARS', '2026-07-01', 'RG 5866/2026 art. 1 inc. f', 'admin', 'Se anula la v2', 2)`,
      );
      expect(await correr(c, reversion)).toMatch(/cargadas por una persona/);
      expect(await numeros()).toEqual([1, 2, 3]);
      expect(await definicion()).toBe(antes);
      expect(await registrada()).toBe(1);
    } finally {
      await c.end();
      await aparte.destruir();
    }

    // Sin cargas de una persona: borra solo la v2 sembrada, vuelve a «solo el número 1» y se puede repetir; la migración se aplica de nuevo.
    const limpia = await crearBaseAparte(base!);
    const l = new pg.Client({ connectionString: limpia.base.dueno });
    await l.connect();
    try {
      const reversion = await readFile(join(CARPETA, REVERSION), "utf8");
      const migracion = await readFile(join(CARPETA, MIGRACION), "utf8");
      expect(await correr(l, reversion)).toBeNull();
      expect(await correr(l, reversion)).toBeNull();
      const restantes = await l.query<{ numero: number }>(
        "select numero from tope_de_consumidor_final order by numero",
      );
      expect(restantes.rows.map((f) => f.numero)).toEqual([1]);
      const definicion = (
        await l.query<{ d: string }>(
          "select pg_get_constraintdef(oid) as d from pg_constraint where conrelid = 'tope_de_consumidor_final'::regclass and conname = 'tope_de_consumidor_final_origen_ck'",
        )
      ).rows[0]?.d;
      expect(definicion).not.toMatch(/ARRAY\[1, 2\]/);
      expect(definicion).toMatch(/numero = 1/);
      expect(
        (await l.query("select 1 from migracion where nombre = $1", [MIGRACION])).rowCount,
      ).toBe(0);
      // Los disparadores de solo inserción siguen en pie después del borrado.
      await expect(
        l.query("delete from tope_de_consumidor_final where numero = 1"),
      ).rejects.toThrow();
      expect(await correr(l, migracion)).toBeNull();
      expect(
        (await l.query("select 1 from tope_de_consumidor_final where numero = 2")).rowCount,
      ).toBe(1);
    } finally {
      await l.end();
      await limpia.destruir();
    }
  });
});
