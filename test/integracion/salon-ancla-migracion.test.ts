import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte } from "./entorno";
import { crearMundo, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";

/**
 * Migración 0148 (AUD-AISL-1 / SAL-ANCLA-1): dos disparadores que cuidan el ancla de la cuenta de una mesa. Sobre una base con datos de antes NO falla ni toca nada (una cuenta abierta con la mesa inactiva, de otra sucursal
 * o inexistente queda como está y la migración la cuenta en un aviso); los disparadores rigen solo para lo nuevo; no se repite sobre una base que ya los tiene; y la REVERSIÓN los quita sin perder ningún dato, se puede
 * repetir y deja libre su fila del registro. Con SQL directo del dueño: los disparadores valen aun para él.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const ARCHIVO = "0148_ancla_de_la_cuenta_de_mesa.sql";
const leer = (...partes: string[]) => readFile(join(CARPETA_DE_MIGRACIONES, ...partes), "utf8");
const AHORA = "2026-12-02T15:00:00Z";

describe.skipIf(base === null)("0148: ancla de la cuenta de una mesa", () => {
  let aparte: Awaited<ReturnType<typeof crearBaseAparte>>;
  let c: pg.Client;
  let m: Mundo;
  let numero = 0;
  beforeAll(async () => {
    if (base === null) return;
    aparte = await crearBaseAparte(base);
    c = new pg.Client({ connectionString: aparte.base.dueno });
    await c.connect();
    m = await crearMundo(c);
  });
  afterAll(async () => {
    await c.end();
    await aparte.destruir();
  });

  const correr = async (sql: string) => {
    await c.query("begin");
    try {
      await c.query(sql);
      await c.query("commit");
    } catch (error) {
      await c.query("rollback");
      throw error;
    }
  };
  const disparadores = async () =>
    (
      await c.query<{ tgname: string }>(
        "select tgname from pg_trigger where not tgisinternal and tgname in ('cuenta_consumo_ancla_de_mesa', 'mesa_sin_cuenta_abierta') order by tgname",
      )
    ).rows.map((f) => f.tgname);
  const mesa = async (activa = true, sucursal: string = m.sucursal) => {
    const id = randomUUID();
    await c.query("begin");
    await c.query(
      `insert into mesa (id, empresa_id, sucursal_id, numero, forma, tamano, columna, fila, creada_por, creada_en)
       values ($1, $2, $3, $4, 'REDONDA', 'CHICA', $5, 1, $6, $7)`,
      [id, m.empresa, sucursal, ++numero, numero, m.persona, AHORA],
    );
    await c.query(
      "insert into mesa_celda (empresa_id, sucursal_id, mesa_id, columna, fila, activa) values ($1, $2, $3, $4, 1, $5)",
      [m.empresa, sucursal, id, numero, activa],
    );
    if (!activa) await c.query("update mesa set activa = false where id = $1", [id]);
    await c.query("commit");
    return id;
  };
  const cuenta = async (ancla: string | null, sucursal: string = m.sucursal) => {
    const id = randomUUID();
    await c.query(
      `insert into cuenta_consumo (id, empresa_id, sucursal_id, ancla_tipo, ancla_id, abierta_por, abierta_en)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [id, m.empresa, sucursal, ancla === null ? null : "salon.mesa", ancla, m.persona, AHORA],
    );
    return id;
  };
  const registro = async () =>
    (await c.query("select 1 from migracion where nombre = $1", [ARCHIVO])).rowCount;

  it("sobre una base con cuentas abiertas ya rotas no falla, no las toca, avisa cuántas son y desde entonces rige solo para lo nuevo", async () => {
    // Se vuelve a la base de antes de 0148 para sembrar lo que una base real podría tener: una cuenta abierta con la mesa inactiva y otra con una mesa que no existe.
    await correr(await leer("reversiones", "0148_revertir_ancla_de_la_cuenta_de_mesa.sql"));
    expect(await disparadores()).toEqual([]);
    const inactiva = await mesa(false);
    const rotaPorInactiva = await cuenta(inactiva);
    const rotaPorInexistente = await cuenta(randomUUID());
    const sana = await cuenta(await mesa());
    const antes = (await c.query("select id, ancla_id, estado from cuenta_consumo order by id"))
      .rows;

    const avisos: string[] = [];
    c.on("notice", (n) => avisos.push(n.message ?? ""));
    await correr(await leer(ARCHIVO));
    expect(avisos.join("\n")).toMatch(/hay 2 cuenta\(s\) ABIERTA\(S\)/);
    expect(await disparadores()).toEqual([
      "cuenta_consumo_ancla_de_mesa",
      "mesa_sin_cuenta_abierta",
    ]);
    // No tocó nada: las filas son las mismas, incluidas las rotas.
    expect(
      (await c.query("select id, ancla_id, estado from cuenta_consumo order by id")).rows,
    ).toEqual(antes);
    expect([rotaPorInactiva, rotaPorInexistente, sana].length).toBe(3);

    // Lo nuevo sí se cuida, aun con SQL del dueño: una cuenta a una mesa inactiva o inexistente se rechaza, a una activa de su sucursal no.
    await expect(cuenta(inactiva)).rejects.toThrow(/cuenta_ancla_mesa_inactiva|desactivada/);
    await expect(cuenta(randomUUID())).rejects.toThrow(/misma sucursal/);
    await expect(cuenta(await mesa(true))).resolves.toBeTruthy();
  });

  it("no se repite sobre una base que ya tiene los disparadores", async () => {
    await expect(c.query(await leer(ARCHIVO))).rejects.toThrow(/ya existen/);
    expect(await disparadores()).toHaveLength(2);
  });

  it("la reversión quita los dos disparadores y sus funciones sin perder datos, se puede repetir, libera su fila del registro y la migración vuelve a aplicarse", async () => {
    const reversion = await leer("reversiones", "0148_revertir_ancla_de_la_cuenta_de_mesa.sql");
    const filas = Number(
      (await c.query<{ n: string }>("select count(*) as n from cuenta_consumo")).rows[0]?.n,
    );
    await correr(reversion);
    expect(await disparadores()).toEqual([]);
    expect(
      (
        await c.query(
          "select 1 from pg_proc where proname in ('cuenta_consumo_ancla_de_mesa', 'mesa_sin_cuenta_abierta')",
        )
      ).rowCount,
    ).toBe(0);
    expect(await registro()).toBe(0);
    expect(
      Number((await c.query<{ n: string }>("select count(*) as n from cuenta_consumo")).rows[0]?.n),
    ).toBe(filas);
    // Sin los disparadores la base vuelve a aceptar la cuenta rota (es lo que había antes), y repetir la reversión no cambia nada.
    await expect(cuenta(randomUUID())).resolves.toBeTruthy();
    await correr(reversion);
    expect(await disparadores()).toEqual([]);
    await correr(await leer(ARCHIVO));
    expect(await disparadores()).toHaveLength(2);
  });
});
