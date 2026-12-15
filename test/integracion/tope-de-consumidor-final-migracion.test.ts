import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import {
  CARACTERES_PERMITIDOS_DE_LA_NORMA,
  ERRORES_DEL_TOPE_POR_RESTRICCION,
  LARGO_MAXIMO_DE_LA_NORMA,
  RESTRICCIONES_DE_DISPARADORES_DEL_TOPE,
} from "../../src/modulos/fiscal/publico";
import { crearBaseAparte } from "./entorno";

/**
 * Migración 0153 (PR-VFCP-TOPE-CF, DEC-FIS-001): el tope de consumidor final sin identificar. La paridad de la norma y del motivo con el código y con 0152, el mapa de restricciones
 * contra el catálogo de la base, lo que puede la aplicación (solo leer por columna), el disparador (número siguiente, no retroactivo, espejo de anulación) y la reversión (frena con
 * cargas de una persona; sin ellas, deja todo como estaba y se puede repetir). Base propia: la tabla es global y la reversión la borra.
 */

const base = inject("baseDePruebas");
const CARPETA = join(import.meta.dirname, "../../migraciones");
const MIGRACION = "0153_tope_de_consumidor_final.sql";
const REVERSION = "reversiones/0153_revertir_tope_de_consumidor_final.sql";

describe.skipIf(base === null)("migración 0153: tope de consumidor final", () => {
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

  const definicion = async (tabla: string, nombre: string): Promise<string> =>
    (
      await dueno.query<{ d: string }>(
        "select pg_get_constraintdef(oid) as d from pg_constraint where conrelid = $1::regclass and conname = $2",
        [tabla, nombre],
      )
    ).rows[0]?.d ?? "";

  const insertar = (cambios: Record<string, unknown> = {}) => {
    const v = {
      importe: "100",
      moneda: "ARS",
      desde: "2999-01-01",
      norma: "RG 1/2026",
      quien: "admin-x",
      motivo: "Prueba",
      ...cambios,
    };
    return dueno.query(
      `insert into tope_de_consumidor_final (numero, importe_en_centavos, moneda, vigente_desde, norma, cargado_por, motivo)
       select coalesce(max(numero), 0) + 1, $1::bigint, $2, $3::date, $4, $5, $6 from tope_de_consumidor_final`,
      [v.importe, v.moneda, v.desde, v.norma, v.quien, v.motivo],
    );
  };

  it("el motivo tiene la forma de 0152 y 0027 (mismo largo y misma lista de permitidos); la norma, la del código (paridad)", async () => {
    const forma = (d: string) => ({
      permitidos: /'(\^\[[^']*(?:''[^']*)*\+\$)'/.exec(d)?.[1],
      largo: /char_length\([a-z_]+\) >= (\d+)\)\s+AND \(char_length\([a-z_]+\) <= (\d+)/
        .exec(d)
        ?.slice(1),
    });
    const original = forma(
      await definicion("diferencia_de_jornada_cerrada", "diferencia_de_jornada_cerrada_motivo_ck"),
    );
    expect(original.permitidos).toBeDefined();
    expect(
      forma(await definicion("tope_de_consumidor_final", "tope_de_consumidor_final_motivo_ck")),
    ).toEqual(original);
    const norma = forma(
      await definicion("tope_de_consumidor_final", "tope_de_consumidor_final_norma_ck"),
    );
    expect(norma.permitidos).toBe(`^[${CARACTERES_PERMITIDOS_DE_LA_NORMA}]+$`);
    expect(norma.largo).toEqual(["1", String(LARGO_MAXIMO_DE_LA_NORMA)]);
    // El del motivo no es vacío: la comparación contra 0152 de arriba no puede pasar «igual» por no haber encontrado nada en ninguno.
    expect(original.largo).toEqual(["1", "500"]);
  });

  it("la base y el código aceptan y rechazan lo mismo en la norma (con y sin caracteres de la lista) y en el motivo", async () => {
    await expect(insertar({ norma: "Resolución General 5700/2025" })).resolves.toBeDefined();
    await expect(insertar({ norma: "RG 5700/2025 (nueva)" })).rejects.toThrow(/norma_ck/);
    await expect(insertar({ norma: "RG\n5700" })).rejects.toThrow(/norma_ck/);
    await expect(insertar({ norma: " RG 5700" })).rejects.toThrow(/norma_ck/);
    await expect(insertar({ norma: "" })).rejects.toThrow(/norma_ck/);
    await expect(insertar({ norma: "N".repeat(LARGO_MAXIMO_DE_LA_NORMA) })).resolves.toBeDefined();
    await expect(insertar({ norma: "N".repeat(LARGO_MAXIMO_DE_LA_NORMA + 1) })).rejects.toThrow(
      /norma_ck/,
    );
    await expect(insertar({ motivo: "Se corrige: ¿está bien? (sí)" })).resolves.toBeDefined();
    await expect(insertar({ motivo: "con <etiqueta>" })).rejects.toThrow(/motivo_ck/);
    await expect(insertar({ motivo: "con\nsalto" })).rejects.toThrow(/motivo_ck/);
    await expect(insertar({ motivo: " con espacio al borde" })).rejects.toThrow(/motivo_ck/);
    await expect(insertar({ motivo: "" })).rejects.toThrow(/motivo_ck/);
    await expect(insertar({ motivo: "m".repeat(500) })).resolves.toBeDefined();
    await expect(insertar({ motivo: "m".repeat(501) })).rejects.toThrow(/motivo_ck/);
  });

  it("solo la versión 1 puede no tener quién ni motivo; cualquier otra los trae (y quién no vacío)", async () => {
    await expect(insertar({ quien: null })).rejects.toThrow(/origen_ck/);
    await expect(insertar({ quien: "" })).rejects.toThrow(/origen_ck/);
    await expect(insertar({ motivo: null })).rejects.toThrow(/origen_ck/);
  });

  it("el mapa de restricciones es EXACTAMENTE las de la tabla (las del catálogo más las que lanza el disparador)", async () => {
    const delCatalogo = (
      await dueno.query<{ conname: string }>(
        // Sin `contype = 'n'`: Postgres 18 guarda los NOT NULL como restricciones en `pg_constraint` (en 16 no están) y no son un motivo de negocio que el código traduzca.
        "select conname from pg_constraint where conrelid = 'tope_de_consumidor_final'::regclass and contype <> 'n'",
      )
    ).rows.map((f) => f.conname);
    const indices = (
      await dueno.query<{ indexname: string }>(
        "select indexname from pg_indexes where tablename = 'tope_de_consumidor_final' and indexname like '%\\_uk'",
      )
    ).rows.map((f) => f.indexname);
    // Las que lanza el disparador con `CONSTRAINT = '...'`: salen del SQL de la migración, no de una lista a mano.
    const sql = await readFile(join(CARPETA, MIGRACION), "utf8");
    const delDisparador = [...sql.matchAll(/CONSTRAINT = '([a-z_]+)'/g)].map((m) => m[1] ?? "");
    expect([...RESTRICCIONES_DE_DISPARADORES_DEL_TOPE].sort()).toEqual(
      [...new Set(delDisparador)].sort(),
    );
    expect(Object.keys(ERRORES_DEL_TOPE_POR_RESTRICCION).sort()).toEqual(
      [...new Set([...delCatalogo, ...indices, ...delDisparador])].sort(),
    );
  });

  it("las columnas obligatorias lo son (importe, moneda, vigencia y norma): un NULL se rechaza, en cualquier versión de Postgres", async () => {
    for (const columna of ["importe", "moneda", "desde", "norma"]) {
      await expect(insertar({ [columna]: null }), columna).rejects.toThrow(
        /null value|not-null|violates/i,
      );
    }
  });

  it("el disparador: el número es el siguiente; no es retroactivo; la anulación repite la versión que anula y no anula una anulación", async () => {
    const [maximo] = (
      await dueno.query<{ n: number }>("select max(numero) as n from tope_de_consumidor_final")
    ).rows;
    const siguiente = (maximo?.n ?? 0) + 1;
    const fila = (numero: number, extra = "") =>
      dueno.query(
        `insert into tope_de_consumidor_final (numero, importe_en_centavos, moneda, vigente_desde, norma, cargado_por, motivo${extra ? ", anula_a" : ""})
         values (${numero}, 100, 'ARS', '2999-01-01', 'RG 1', 'a', 'm'${extra ? `, ${extra}` : ""})`,
      );
    await expect(fila(siguiente + 1)).rejects.toThrow(/tiene que ser/);
    await expect(fila(1)).rejects.toThrow(/tiene que ser|duplicate|unique/i);
    await expect(insertar({ desde: "2000-01-01" })).rejects.toThrow(/día anterior a hoy/);
    // Una anulación repite los datos de lo que anula: con otros datos, se rechaza.
    const anulable = siguiente;
    await fila(anulable);
    await expect(
      dueno.query(
        `insert into tope_de_consumidor_final (numero, importe_en_centavos, moneda, vigente_desde, norma, cargado_por, motivo, anula_a)
         values (${anulable + 1}, 999, 'ARS', '2999-01-01', 'RG 1', 'a', 'm', ${anulable})`,
      ),
    ).rejects.toThrow(/repite los datos/);
    await dueno.query(
      `insert into tope_de_consumidor_final (numero, importe_en_centavos, moneda, vigente_desde, norma, cargado_por, motivo, anula_a)
       values (${anulable + 1}, 100, 'ARS', '2999-01-01', 'RG 1', 'a', 'm', ${anulable})`,
    );
    // Una versión se anula UNA vez, y una anulación no se anula.
    await expect(
      dueno.query(
        `insert into tope_de_consumidor_final (numero, importe_en_centavos, moneda, vigente_desde, norma, cargado_por, motivo, anula_a)
         values (${anulable + 2}, 100, 'ARS', '2999-01-01', 'RG 1', 'a', 'm', ${anulable})`,
      ),
    ).rejects.toThrow(/anula_uk|duplicate|unique/i);
    await expect(
      dueno.query(
        `insert into tope_de_consumidor_final (numero, importe_en_centavos, moneda, vigente_desde, norma, cargado_por, motivo, anula_a)
         values (${anulable + 2}, 100, 'ARS', '2999-01-01', 'RG 1', 'a', 'm', ${anulable + 1})`,
      ),
    ).rejects.toThrow(/no anula otra anulación|repite los datos/);
  });

  it("la aplicación lee por columna y NO puede insertar, actualizar ni borrar; la plataforma no puede actualizar ni borrar", async () => {
    const app = new pg.Client({ connectionString: propia.base.app });
    await app.connect();
    try {
      await expect(app.query("select norma from tope_de_consumidor_final")).rejects.toThrow(
        /permission denied/i,
      );
      await expect(app.query("select cargado_por from tope_de_consumidor_final")).rejects.toThrow(
        /permission denied/i,
      );
      await expect(
        app.query("insert into tope_de_consumidor_final (numero) values (99999)"),
      ).rejects.toThrow(/permission denied/i);
      await expect(app.query("update tope_de_consumidor_final set moneda = 'ARS'")).rejects.toThrow(
        /permission denied/i,
      );
      await expect(app.query("delete from tope_de_consumidor_final")).rejects.toThrow(
        /permission denied/i,
      );
    } finally {
      await app.end();
    }
    const plataforma = new pg.Client({ connectionString: propia.base.plataforma });
    await plataforma.connect();
    try {
      await expect(
        plataforma.query("update tope_de_consumidor_final set moneda = 'ARS'"),
      ).rejects.toThrow(/permission denied/i);
      await expect(plataforma.query("delete from tope_de_consumidor_final")).rejects.toThrow(
        /permission denied/i,
      );
    } finally {
      await plataforma.end();
    }
  });

  it("la reversión frena con cargas de una persona; sin ellas deja todo como estaba, se repite y la migración vuelve a aplicarse", async () => {
    const aparte = await crearBaseAparte(base!);
    const c = new pg.Client({ connectionString: aparte.base.dueno });
    await c.connect();
    try {
      const reversion = await readFile(join(CARPETA, REVERSION), "utf8");
      const correr = async (texto: string): Promise<string | null> => {
        try {
          await c.query(`begin; ${texto}; commit;`);
          return null;
        } catch (e) {
          await c.query("rollback");
          return (e as { message: string }).message;
        }
      };
      const existe = async () =>
        (
          await c.query<{ t: string | null }>(
            "select to_regclass('public.tope_de_consumidor_final')::text as t",
          )
        ).rows[0]?.t !== null;
      const filas = async () =>
        Number(
          (await c.query<{ n: string }>("select count(*)::text as n from tope_de_consumidor_final"))
            .rows[0]?.n,
        );

      // Con una carga de una persona, FRENA y no borra nada.
      await c.query(
        `insert into tope_de_consumidor_final (numero, importe_en_centavos, moneda, vigente_desde, norma, cargado_por, motivo)
         values (3, 100, 'ARS', '2999-01-01', 'RG 1', 'admin', 'Prueba')`,
      );
      expect(await correr(reversion)).toMatch(/cargadas por una persona/);
      expect(await existe()).toBe(true);
      // La 1 y la 2 son las sembradas por las migraciones 0153 y 0155; la 3 es la de la persona.
      expect(await filas()).toBe(3);
    } finally {
      await c.end();
      await aparte.destruir();
    }

    // Con solo la sembrada, la reversión borra todo (también su fila del registro) y se puede repetir; la migración vuelve a crear la sembrada.
    const limpia = await crearBaseAparte(base!);
    const l = new pg.Client({ connectionString: limpia.base.dueno });
    await l.connect();
    try {
      const reversion = await readFile(join(CARPETA, REVERSION), "utf8");
      const migracion = await readFile(join(CARPETA, MIGRACION), "utf8");
      await l.query(`begin; ${reversion}; commit;`);
      await l.query(`begin; ${reversion}; commit;`);
      expect(
        (await l.query("select to_regclass('public.tope_de_consumidor_final')::text as t")).rows[0],
      ).toEqual({ t: null });
      expect(
        (await l.query("select 1 from migracion where nombre = $1", [MIGRACION])).rowCount,
      ).toBe(0);
      await l.query(`begin; ${migracion}; commit;`);
      expect(
        (
          await l.query<{ n: string }>(
            "select count(*)::text as n from tope_de_consumidor_final where numero = 1 and cargado_por is null and importe_en_centavos = 1000000000",
          )
        ).rows[0]?.n,
      ).toBe("1");
    } finally {
      await l.end();
      await limpia.destruir();
    }
  });
});
