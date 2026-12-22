import { readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { leerMateriasPrimas } from "../../scripts/materias-primas-de-cliente";
import { productoDeBase } from "./catalogo-apoyo";
import { sembrarMarcaPrincipalDePrueba } from "./marcas-de-prueba";
import {
  acepta,
  check,
  crearMundo,
  intentoDelDueno,
  sinConfirmar,
  type Mundo,
} from "./fiscal-apoyo";
import type { BaseDePruebas } from "./global";
import { baseConMigraciones, CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";

/**
 * Migración 0217 (DEC-COM-209): la materia prima y el insumo pueden guardar su alícuota. Previene: que aflojar el CHECK toque filas o deje entrar la alícuota en el elaborado, y que la
 * reversión borre en silencio las alícuotas cargadas. Se prueba sobre los datos de la forma de la carga del hotel (las materias primas sin alícuota) puestos ANTES de migrar.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const MIGRACION = "0217_alicuota_en_materia_prima_e_insumo.sql";
const REVERSION = "0217_revertir_alicuota_en_materia_prima_e_insumo.sql";

describe.skipIf(base === null)("0217: la alícuota en materia prima e insumo", () => {
  let aparte: Awaited<ReturnType<typeof baseConMigraciones>>["aparte"];
  let dueno: pg.Client;
  let m: Mundo;
  const cargados: string[] = [];

  const leida = leerMateriasPrimas(
    JSON.parse(
      readFileSync(
        join(import.meta.dirname, "../../scripts/clientes/hdn-materias-primas.json"),
        "utf8",
      ),
    ),
  );
  if (!leida.ok) throw new Error("el archivo de materias primas del hotel tiene que leerse");
  const delHotel = leida.materiasPrimas.productos;

  const sql = (...ruta: string[]) => readFile(join(CARPETA_DE_MIGRACIONES, ...ruta), "utf8");
  const filas = () =>
    dueno
      .query<{ fila: string }>("select p::text as fila from producto p order by id")
      .then((r) => r.rows.map((x) => x.fila));
  const guardar = (id: string, alicuota: string) =>
    intentoDelDueno(dueno, "update producto set alicuota_iva = $2 where id = $1", [id, alicuota]);

  beforeAll(async () => {
    if (base === null) return;
    const anteriores = readdirSync(CARPETA_DE_MIGRACIONES).filter(
      (f) => f.endsWith(".sql") && f < MIGRACION,
    );
    const armada = await baseConMigraciones(base as BaseDePruebas, anteriores);
    aparte = armada.aparte;
    dueno = armada.cliente;
    await sembrarMarcaPrincipalDePrueba(aparte.base.dueno);
    m = await crearMundo(dueno);
    for (const p of delHotel) {
      cargados.push(
        await productoDeBase(dueno, m.empresa, {
          nombre: p.nombre,
          clase: p.claseDeUso,
          unidadBase: p.unidadBaseId,
          dimension:
            p.unidadBaseId === "UNIDAD"
              ? "CONTEO"
              : p.unidadBaseId === "LITRO" || p.unidadBaseId === "MILILITRO"
                ? "VOLUMEN"
                : "MASA",
          alicuota: null,
          faltaCompletar: true,
        }),
      );
    }
  });
  afterAll(async () => {
    await dueno?.end();
    await aparte?.destruir();
  });

  it("antes de migrar la materia prima no admite alícuota; la migración no cambia ninguna fila y después sí", async () => {
    expect(delHotel).toHaveLength(125);
    await sinConfirmar(dueno, async () => {
      check(await guardar(cargados[0] as string, "10.5"), "producto_clase_sin_venta_ck");
    });
    const antes = await filas();
    await dueno.query(await sql(MIGRACION));
    expect(await filas()).toEqual(antes);
    await sinConfirmar(dueno, async () => {
      for (const id of cargados) acepta(await guardar(id, "10.5"));
      const insumo = await productoDeBase(dueno, m.empresa, { clase: "INSUMO", alicuota: null });
      acepta(await guardar(insumo, "21"));
      check(await guardar(insumo, "EXENTO"), "producto_alicuota_ck");
      const elaborado = await productoDeBase(dueno, m.empresa, {
        clase: "ELABORADO",
        alicuota: null,
      });
      check(await guardar(elaborado, "21"), "producto_clase_sin_venta_ck");
    });
    // Una alícuota en materia prima no la hace vendible.
    await sinConfirmar(dueno, async () => {
      await dueno.query(
        "update producto set alicuota_iva = '21', falta_completar = false where id = $1",
        [cargados[0]],
      );
      const r = await dueno.query<{ se_vende: boolean }>(
        "select se_vende from producto where id = $1",
        [cargados[0]],
      );
      expect(r.rows[0]?.se_vende).toBe(false);
    });
  });

  it("la reversión frena si hay materias primas con alícuota; sin ellas vuelve el control anterior y la migración se puede volver a aplicar", async () => {
    const reversion = await sql("reversiones", REVERSION);
    await sinConfirmar(dueno, async () => {
      await dueno.query("update producto set alicuota_iva = '10.5' where id = $1", [cargados[0]]);
      await dueno.query("savepoint s");
      await expect(dueno.query(reversion)).rejects.toMatchObject({ code: "55000" });
      await dueno.query("rollback to savepoint s");
      await dueno.query("update producto set alicuota_iva = null where id = $1", [cargados[0]]);
      await dueno.query(reversion);
      check(await guardar(cargados[0] as string, "10.5"), "producto_clase_sin_venta_ck");
      await dueno.query(await sql(MIGRACION));
      acepta(await guardar(cargados[0] as string, "10.5"));
    });
  });
});
