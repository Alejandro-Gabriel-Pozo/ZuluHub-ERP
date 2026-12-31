import { randomUUID } from "node:crypto";
import { copyFile, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { describe, expect, inject, it, vi } from "vitest";
import { aplicarMigraciones } from "../../src/adaptadores/postgres/migraciones";
import { crearBaseAparte } from "./entorno";
import { crearComprobante, crearEscenario } from "./facturacion-apoyo";
import { sembrarMarcaPrincipalDePrueba } from "./marcas-de-prueba";

/**
 * 0364 (nombres internos: ticket → renglón de reserva y origen de comprobante → reserva): ida y vuelta, y que aborta si ya hay comprobantes con el origen viejo (no se reescriben). Con base descartable.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const CARPETA = join(import.meta.dirname, "../../migraciones");
const ARCHIVO = "0364_renombrar_estadia_a_reserva.sql";
const REVERSION = join(CARPETA, "reversiones/0364_revertir_renombrar_estadia_a_reserva.sql");

/** Una base aparte con las migraciones hasta la anterior a 0364, y una carpeta a la que sumarle 0364 cuando haga falta. */
async function baseAnterior() {
  if (base === null) throw new Error("sin base");
  const aparte = await crearBaseAparte(base, { migrar: false });
  const carpeta = await mkdtemp(join(tmpdir(), "pedernal-mig-0364-"));
  const previas = (await readdir(CARPETA)).filter(
    (n) => /^\d{4}_[a-z0-9_]+\.sql$/.test(n) && n < ARCHIVO,
  );
  for (const archivo of previas) await copyFile(join(CARPETA, archivo), join(carpeta, archivo));
  await aplicarMigraciones(aparte.base.dueno, carpeta);
  await sembrarMarcaPrincipalDePrueba(aparte.base.dueno);
  const c = new pg.Client({ connectionString: aparte.base.dueno });
  await c.connect();
  return {
    c,
    migrar0364: async () => {
      await copyFile(join(CARPETA, ARCHIVO), join(carpeta, ARCHIVO));
      return aplicarMigraciones(aparte.base.dueno, carpeta);
    },
    cerrar: async () => {
      await c.end();
      await aparte.destruir();
      await rm(carpeta, { recursive: true, force: true });
    },
  };
}

/** Todo lo que la migración puede tocar, como texto ordenado: columnas, restricciones, índices, funciones, permisos por columna y el registro de migraciones con su huella. */
async function esquema(c: pg.Client): Promise<string[]> {
  const { rows } = await c.query<{ linea: string }>(`
    select linea from (
      select 'columna ' || table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable as linea
        from information_schema.columns where table_schema = 'public'
      union all select 'restriccion ' || conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace
      union all select 'indice ' || indexdef from pg_indexes where schemaname = 'public'
      union all select 'funcion ' || proname || ' ' || prosrc || ' ' || coalesce(proacl::text, '') from pg_proc where pronamespace = 'public'::regnamespace
      union all select 'permiso ' || grantee || ' ' || table_name || '.' || column_name || ' ' || privilege_type from information_schema.column_privileges where table_schema = 'public'
      union all select 'migracion ' || (to_jsonb(m.*) - 'aplicada_en')::text from migracion m
    ) t order by linea`);
  return rows.map((r) => r.linea);
}

const revertir = async (c: pg.Client) => c.query(await readFile(REVERSION, "utf8"));

describe.skipIf(base === null)("migración 0364: estadía → reserva en los nombres internos", () => {
  it("ida y vuelta: migrar, revertir deja el esquema idéntico, y migrar de nuevo deja lo mismo que la primera vez", async () => {
    const b = await baseAnterior();
    try {
      const antes = await esquema(b.c);
      await b.migrar0364();
      const despues = await esquema(b.c);
      expect(despues).not.toEqual(antes);
      expect(
        despues.filter((l) => /cargado_a_estadia_id|'(REEMISION_DE_)?ESTADIA'/.test(l)),
      ).toEqual([]);
      await revertir(b.c);
      expect(await esquema(b.c)).toEqual(antes);
      await expect(revertir(b.c)).rejects.toThrow(/0364 no está aplicada/);
      await b.migrar0364();
      expect(await esquema(b.c)).toEqual(despues);
    } finally {
      await b.cerrar();
    }
  });

  it("con un comprobante con el origen viejo aborta entera, con el motivo; con uno nuevo la reversión frena", async () => {
    const viejo = await baseAnterior();
    try {
      const e = await crearEscenario(viejo.c);
      await crearComprobante(viejo.c, e, { origen_tipo: "ESTADIA", origen_id: randomUUID() });
      const antes = await esquema(viejo.c);
      await expect(viejo.migrar0364()).rejects.toThrow(/hay comprobantes con origen ESTADIA/);
      expect(await esquema(viejo.c)).toEqual(antes);
    } finally {
      await viejo.cerrar();
    }
    const nuevo = await baseAnterior();
    try {
      await nuevo.migrar0364();
      const e = await crearEscenario(nuevo.c);
      await crearComprobante(nuevo.c, e, { origen_tipo: "RESERVA", origen_id: randomUUID() });
      await expect(revertir(nuevo.c)).rejects.toThrow(/0364 no se revierte/);
    } finally {
      await nuevo.cerrar();
    }
  });
});
