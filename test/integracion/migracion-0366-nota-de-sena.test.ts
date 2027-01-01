import { copyFile, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { describe, expect, inject, it, vi } from "vitest";
import { aplicarMigraciones } from "../../src/adaptadores/postgres/migraciones";
import { crearBaseAparte } from "./entorno";
import { sembrarMarcaPrincipalDePrueba } from "./marcas-de-prueba";

/**
 * 0366 (nota de crédito total sobre la seña que cubre toda la estadía): los cuerpos redefinidos son los anteriores salvo la condición nueva, y la reversión sin datos los deja idénticos. Con base descartable.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const CARPETA = join(import.meta.dirname, "../../migraciones");
const ARCHIVO = "0366_nota_total_de_sena_que_cubre_todo.sql";
const REVERSION = join(CARPETA, "reversiones/0366_revertir_nota_total_de_sena_que_cubre_todo.sql");

/** Una base aparte con las migraciones hasta la anterior a 0366, y una carpeta a la que sumarle 0366 cuando haga falta. */
async function baseAnterior() {
  if (base === null) throw new Error("sin base");
  const aparte = await crearBaseAparte(base, { migrar: false });
  const carpeta = await mkdtemp(join(tmpdir(), "pedernal-mig-0366-"));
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
    migrar0366: async () => {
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

async function cuerpos(c: pg.Client): Promise<Map<string, string>> {
  const { rows } = await c.query<{ f: string; t: string }>(
    "select oid::regprocedure::text as f, prosrc || coalesce(proacl::text, '') as t from pg_proc where pronamespace = 'public'::regnamespace and prokind = 'f' order by 1",
  );
  return new Map(rows.map((r) => [r.f, r.t]));
}

/** Lo que 0366 suma a cada función; sacándolo tiene que quedar el cuerpo anterior, letra por letra. */
const AGREGADOS = [
  /\n {5}-- 0366: la nota que completa el total[\s\S]*?sigue_valiendo\(d\.empresa_id, d\.facturacion_id\)\)\)/,
  /\n {14}-- 0366: solo las facturas de seña[^\n]*\n {14}AND s\.creado_en <= f\.creado_en/,
];

describe.skipIf(base === null)(
  "migración 0366: nota total de la seña que cubre toda la estadía",
  () => {
    it("redefine dos funciones sumando solo la condición nueva, y la reversión sin datos las deja idénticas", async () => {
      const b = await baseAnterior();
      try {
        const antes = await cuerpos(b.c);
        await b.migrar0366();
        const despues = await cuerpos(b.c);
        expect(
          [...despues]
            .filter(([f, t]) => antes.get(f) !== t)
            .map(([f]) => f)
            .sort(),
        ).toEqual([
          "facturacion_de_estadia_sigue_valiendo(uuid,uuid)",
          "nota_de_sena_validar_alta()",
        ]);
        const sinLoNuevo = new Map(
          [...despues].map(([f, t]) => [f, AGREGADOS.reduce((x, re) => x.replace(re, ""), t)]),
        );
        expect(sinLoNuevo).toEqual(antes);
        const reversion = await readFile(REVERSION, "utf8");
        await b.c.query(reversion);
        expect(await cuerpos(b.c)).toEqual(antes);
        await expect(b.c.query(reversion)).rejects.toThrow(/0366 no está aplicada/);
      } finally {
        await b.cerrar();
      }
    });
  },
);
