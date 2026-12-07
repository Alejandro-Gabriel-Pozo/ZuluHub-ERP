import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nivelDeNacimientoDe } from "../../src/capacidades/controles/catalogo";
import { sucursalId } from "../../src/primitivas/identificadores/marca";
import { crearBaseAparte, crearEmpresaActiva, crearEntornoDePrueba } from "./entorno";
import { sucursalDe } from "./fixtures-identidad";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";

/**
 * La migración 0143 (DEC-STK-011 y DEC-STK-014: `stock.existencia_negativa` en `AVISAR` también para las empresas sin configuración) contra una base real. Es de DATOS y solo
 * AGREGA: una empresa sin ninguna fila recibe la suya; las que ya eligieron (`PERMITIR` de la empresa, `AVISAR` de una sucursal, `AVISAR` propio) no cambian; repetirla no cambia
 * nada; y la reversión borra solo lo que la migración insertó (no una fila que alguien cambió después ni una que existía). Previene: una migración que pise lo que una empresa eligió,
 * que no se pueda repetir o que su reversión se lleve filas ajenas.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

const CONTROL = "stock.existencia_negativa";
const NOMBRE = "0143_nivel_de_existencia_negativa_en_avisar.sql";
const MIGRACION = NOMBRE;
const REVERSION = "reversiones/0143_revertir_nivel_de_existencia_negativa_en_avisar.sql";

describe.skipIf(base === null)("0143 existencia negativa en AVISAR contra una base real", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entorno: ReturnType<typeof crearEntornoDePrueba>;
  let dueno: pg.Client;
  let sql: { migracion: string; reversion: string };
  const avisos: string[] = [];

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entorno = crearEntornoDePrueba(propia.base, 4);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    dueno.on("notice", (n) => avisos.push(n.message ?? ""));
    await dueno.connect();
    sql = {
      migracion: await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8"),
      reversion: await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8"),
    };
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  });

  const escenario = async () => {
    const { empresa } = await crearEmpresaActiva(entorno);
    const central = sucursalId(await sucursalDe(dueno, empresa));
    return { empresa, central };
  };
  const filas = async (empresa: string) =>
    (
      await dueno.query<{ nivel: string; sucursal_id: string | null; version: number }>(
        "select nivel, sucursal_id, version from nivel_de_control where empresa_id = $1 and control = $2 order by sucursal_id nulls first",
        [empresa, CONTROL],
      )
    ).rows;
  const sembrar = (empresa: string, sucursal: string | null, nivel: string) =>
    dueno.query(
      "insert into nivel_de_control (empresa_id, sucursal_id, control, nivel) values ($1, $2, $3, $4)",
      [empresa, sucursal, CONTROL, nivel],
    );
  const sinFila = async () =>
    (
      await dueno.query<{ n: string }>(
        `select count(*) as n from empresa e
          where not exists (select 1 from nivel_de_control n where n.empresa_id = e.id and n.control = $1)`,
        [CONTROL],
      )
    ).rows[0]?.n;

  it("agrega la fila AVISAR solo a las empresas sin ninguna; no cambia las que ya eligieron; repetirla no cambia nada; la reversión borra solo lo insertado por ella", async () => {
    const a = await escenario(); // sin fila: recibe AVISAR
    const b = await escenario(); // eligió PERMITIR de la empresa: se conserva
    const c = await escenario(); // tiene AVISAR de UNA sucursal y nada de la empresa: no es «sin fila», no se toca
    const d = await escenario(); // ya tenía AVISAR propio, anterior a la migración: la reversión no lo borra
    const f = await escenario(); // sin fila: recibe AVISAR y después una persona lo cambia
    await sembrar(b.empresa, null, "PERMITIR");
    await sembrar(c.empresa, c.central, "AVISAR");
    await sembrar(d.empresa, null, "AVISAR");

    await dueno.query("BEGIN");
    try {
      // En el ejecutor real, el registro `migracion` toma `aplicada_en` con el `now()` de la misma transacción que la migración: acá se reproduce.
      await dueno.query("update migracion set aplicada_en = now() where nombre = $1", [NOMBRE]);
      const esperadas = Number(await sinFila());
      expect(esperadas).toBeGreaterThanOrEqual(2);

      avisos.length = 0;
      await dueno.query(sql.migracion);
      expect(
        avisos.some((m) =>
          m.includes(`${esperadas} empresa(s) sin configuración recibieron la fila`),
        ),
      ).toBe(true);
      expect(await sinFila()).toBe("0"); // la empresa C tiene fila de sucursal: ya no figura sin fila
      const nacimiento = nivelDeNacimientoDe(CONTROL);
      expect((await filas(a.empresa)).map((x) => [x.nivel, x.sucursal_id, x.version])).toEqual([
        [nacimiento, null, 1],
      ]);
      // El literal de la migración y el catálogo del código dicen lo mismo.
      expect(nacimiento).toBe("AVISAR");
      expect((await filas(b.empresa)).map((x) => [x.nivel, x.sucursal_id])).toEqual([
        ["PERMITIR", null],
      ]);
      expect((await filas(c.empresa)).map((x) => [x.nivel, x.sucursal_id])).toEqual([
        ["AVISAR", c.central],
      ]);
      expect((await filas(d.empresa)).map((x) => [x.nivel, x.sucursal_id, x.version])).toEqual([
        ["AVISAR", null, 1],
      ]);

      // Repetirla no cambia nada: ninguna empresa queda sin fila para recibirla.
      avisos.length = 0;
      await dueno.query(sql.migracion);
      expect(
        avisos.some((m) => m.includes("0 empresa(s) sin configuración recibieron la fila")),
      ).toBe(true);
      expect((await filas(a.empresa)).map((x) => x.version)).toEqual([1]);

      // Una persona cambia después la fila de F (la versión sube): la reversión no la toca.
      await dueno.query(
        "update nivel_de_control set nivel = 'PERMITIR' where empresa_id = $1 and control = $2",
        [f.empresa, CONTROL],
      );

      avisos.length = 0;
      await dueno.query(sql.reversion);
      expect(avisos.some((m) => m.includes("fila(s) de 0143 borradas"))).toBe(true);
      expect(await filas(a.empresa)).toEqual([]);
      expect((await filas(b.empresa)).map((x) => x.nivel)).toEqual(["PERMITIR"]);
      expect((await filas(c.empresa)).map((x) => [x.nivel, x.sucursal_id])).toEqual([
        ["AVISAR", c.central],
      ]);
      expect((await filas(d.empresa)).map((x) => [x.nivel, x.version])).toEqual([["AVISAR", 1]]);
      expect((await filas(f.empresa)).map((x) => [x.nivel, x.version])).toEqual([["PERMITIR", 2]]);
      // El disparador que impide borrar volvió a encenderse y el registro ya no figura la migración (se puede volver a aplicar).
      const disparador = await dueno.query<{ tgenabled: string }>(
        "select tgenabled from pg_trigger where tgname = 'nivel_de_control_sin_borrado'",
      );
      expect(disparador.rows[0]?.tgenabled).toBe("O");
      const registro = await dueno.query("select 1 from migracion where nombre = $1", [NOMBRE]);
      expect(registro.rowCount).toBe(0);

      // Repetir la reversión no cambia nada ni falla.
      await dueno.query(sql.reversion);
      expect((await filas(b.empresa)).map((x) => x.nivel)).toEqual(["PERMITIR"]);
    } finally {
      await dueno.query("ROLLBACK");
    }
  });

  it("el rol de la aplicación no puede borrar filas de nivel_de_control (la reversión es del dueño de la base)", async () => {
    const a = await escenario();
    await sembrar(a.empresa, null, "AVISAR");
    const app = new pg.Client({ connectionString: propia.base.app });
    await app.connect();
    try {
      await expect(
        app.query("delete from nivel_de_control where empresa_id = $1", [a.empresa]),
      ).rejects.toBeDefined();
    } finally {
      await app.end();
    }
    expect((await filas(a.empresa)).map((x) => x.nivel)).toEqual(["AVISAR"]);
  });
});
