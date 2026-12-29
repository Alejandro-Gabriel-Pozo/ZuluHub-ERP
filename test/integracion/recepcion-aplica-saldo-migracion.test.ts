import { readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte } from "./entorno";

/**
 * 0278 (A-119): la plantilla de recepción (OPERADOR) suma «aplicar saldo a favor» también en una base que ya tenía las plantillas sincronizadas; «deshacer» nunca. Correrla otra vez no agrega versiones
 * y la reversión frena si ya se usó. Contra una base real.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const APLICAR = "cuenta_corriente.aplicar_saldo_a_favor";
const DESHACER = "cuenta_corriente.deshacer_saldo_a_favor";
const migracion = () => readFileSync("migraciones/0278_recepcion_aplica_saldo_a_favor.sql", "utf8");
const reversion = () =>
  readFileSync("migraciones/reversiones/0278_revertir_recepcion_aplica_saldo_a_favor.sql", "utf8");

describe.skipIf(base === null)("0278: recepción aplica el saldo a favor", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    if (base === null) return;
    await dueno.end();
    await propia.destruir();
  });

  const vigente = async (clave: string) => {
    const { rows } = await dueno.query<{ numero: number; acciones: string[] }>(
      "select numero, acciones from version_de_plantilla where clave = $1 order by numero desc limit 1",
      [clave],
    );
    return rows[0] as { numero: number; acciones: string[] };
  };

  it("recepción aplica y no deshace; el administrador las dos", async () => {
    const operador = (await vigente("OPERADOR")).acciones;
    expect([operador.includes(APLICAR), operador.includes(DESHACER)]).toEqual([true, false]);
    const admin = (await vigente("ADMINISTRADOR")).acciones;
    expect([admin.includes(APLICAR), admin.includes(DESHACER)]).toEqual([true, true]);
  });

  it("correrla otra vez no agrega versiones", async () => {
    const antes = await vigente("OPERADOR");
    await dueno.query(migracion());
    expect(await vigente("OPERADOR")).toEqual(antes);
  });

  it("la reversión saca solo esa acción con una versión nueva, y volver a aplicarla la repone", async () => {
    const antes = await vigente("OPERADOR");
    await dueno.query(reversion());
    const sin = await vigente("OPERADOR");
    expect(sin).toEqual({
      numero: antes.numero + 1,
      acciones: antes.acciones.filter((a) => a !== APLICAR),
    });
    await dueno.query(migracion());
    expect((await vigente("OPERADOR")).acciones.sort()).toEqual([...antes.acciones].sort());
  });
});
