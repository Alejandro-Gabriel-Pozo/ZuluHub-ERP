import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";

/**
 * La migración 0150 (AUD-PERM-1, H8: aceptar una invitación no asigna una sucursal inactiva) contra una base real: su reversión deja las políticas como en 0002, volver a aplicarla las deja como
 * quedaron, y la reversión se puede repetir. Previene: una reversión que deje la política de lectura de `sucursal` abierta o que no restaure las dos políticas de la asignación del invitado.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

const MIGRACION = "0150_invitacion_con_sucursal_activa.sql";
const REVERSION = "0150_revertir_invitacion_con_sucursal_activa.sql";

describe.skipIf(base === null)("0150 invitación con sucursal activa contra una base real", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let migracion: string;
  let reversion: string;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    migracion = await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8");
    reversion = await readFile(join(CARPETA_DE_MIGRACIONES, "reversiones", REVERSION), "utf8");
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  const politicas = async () =>
    (
      await dueno.query<{ tablename: string; policyname: string; with_check: string | null }>(
        `select tablename, policyname, with_check from pg_policies
         where schemaname = 'public' and policyname in ('sucursal_invitado_leer', 'asignacion_sucursal_invitado_alta', 'asignacion_sucursal_invitado_reactivar')
         order by policyname`,
      )
    ).rows;
  const exigeActiva = (p: { with_check: string | null }) =>
    /su\.activa|\.activa\)/.test(p.with_check ?? "") && /sucursal su/.test(p.with_check ?? "");
  const correr = async (texto: string) => {
    await dueno.query("BEGIN");
    try {
      await dueno.query(texto);
      await dueno.query("COMMIT");
    } catch (e) {
      await dueno.query("ROLLBACK");
      throw e;
    }
  };

  it("aplicada: hay política de lectura y las dos de la asignación exigen sucursal activa", async () => {
    const ps = await politicas();
    expect(ps.map((p) => p.policyname)).toEqual([
      "asignacion_sucursal_invitado_alta",
      "asignacion_sucursal_invitado_reactivar",
      "sucursal_invitado_leer",
    ]);
    expect(ps.filter((p) => p.tablename === "asignacion_sucursal").every(exigeActiva)).toBe(true);
  });

  it("la reversión borra la lectura, restaura las dos políticas sin exigir sucursal activa y se puede repetir; volver a aplicar 0150 las deja como estaban", async () => {
    const antes = await politicas();
    await correr(reversion);
    const revertidas = await politicas();
    expect(revertidas.map((p) => p.policyname)).toEqual([
      "asignacion_sucursal_invitado_alta",
      "asignacion_sucursal_invitado_reactivar",
    ]);
    expect(revertidas.some(exigeActiva)).toBe(false);
    expect(
      (await dueno.query("select 1 from migracion where nombre = $1", [MIGRACION])).rowCount,
    ).toBe(0);

    await correr(reversion);
    expect(await politicas()).toEqual(revertidas);

    await correr(migracion);
    expect(await politicas()).toEqual(antes);
  });
});
