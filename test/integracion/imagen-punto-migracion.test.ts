import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type pg from "pg";
import { describe, expect, inject, it, vi } from "vitest";
import { aplicarMigraciones } from "../../src/adaptadores/postgres/migraciones";
import { valorDe } from "./catalogo-apoyo";
import type { BaseDePruebas } from "./global";
import { direccionDeImagen, empresaConPortal, montarPortal, nuevoId } from "./portal-apoyo";

/**
 * Migración 0121 contra una base real: el id público de una imagen admite puntos DENTRO de un tramo (decisión del dueño, 01/12/2026). Se prueba de punta a punta (el caso de uso guarda la imagen con puntos y la base la acepta) y
 * la reversión (frena con una imagen con punto, sin ellas vuelve la regla vieja, es repetible y borra su fila del registro para volver a aplicarla). La comparación borde a borde con el código está en `carta-identidad.test.ts`.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });
const CARPETA = join(import.meta.dirname, "../../migraciones/reversiones");
const CON_PUNTOS = direccionDeImagen("WhatsApp_Image_2026-08-13_at_12.05.40_wrq6c9");

const correr = async (c: pg.Client, sql: string) => {
  await c.query("begin");
  try {
    await c.query(sql);
    await c.query("commit");
  } catch (e) {
    await c.query("rollback");
    throw e;
  }
};

describe.skipIf(base === null)("migración 0121: punto en el id de la imagen", () => {
  it("el portal guarda una imagen con puntos en el id, la base la acepta, y la reversión frena con ella y sin ella vuelve la regla vieja (repetible, con registro)", async () => {
    const c = await montarPortal(base as BaseDePruebas);
    try {
      const valida = async (id: string) =>
        (
          await c.dueno.query<{ ok: boolean }>(
            "select imagen_externa_valida('CLOUDINARY', 'mi-cuenta', $1, '1700000000', 'jpg') as ok",
            [id],
          )
        ).rows[0]?.ok;
      expect(await valida("a.b")).toBe(true);
      expect(await valida("12.05.40")).toBe(true);
      for (const mala of ["a..b", ".a", "a.", "a/.b", "a./b", "a%2eb", "a.b."])
        expect(await valida(mala), mala).toBe(false);

      const m = await empresaConPortal(c);
      valorDe(
        await c.casos.guardarPortalDeLaVidriera(m.e.gerente, {
          id: nuevoId(),
          variante: "B",
          logoVisible: true,
          imagen: CON_PUNTOS,
        }),
      );
      const guardado = await c.dueno.query<{ imagen_id_publico: string }>(
        "select imagen_id_publico from portal_de_empresa where empresa_id = $1",
        [m.e.empresa],
      );
      expect(guardado.rows[0]?.imagen_id_publico).toBe(
        "WhatsApp_Image_2026-08-13_at_12.05.40_wrq6c9",
      );

      const r121 = await readFile(
        join(CARPETA, "0121_revertir_punto_en_el_id_de_imagen.sql"),
        "utf8",
      );
      await expect(correr(c.dueno, r121)).rejects.toThrow(/imágenes con punto/);
      expect(await valida("a.b")).toBe(true);
      // Sin ids con punto la reversión corre, se puede repetir y vuelve la regla de 0077.
      await c.dueno.query(
        "update portal_de_empresa set imagen_id_publico = 'sin-puntos' where empresa_id = $1",
        [m.e.empresa],
      );
      await correr(c.dueno, r121);
      await correr(c.dueno, r121);
      expect(await valida("a.b")).toBe(false);
      expect(await valida("a/b-c_d")).toBe(true);
      const registro = await c.dueno.query(
        "select 1 from migracion where nombre = '0121_punto_en_el_id_de_imagen.sql'",
      );
      expect(registro.rows).toEqual([]);
      // Volver a aplicarla la recrea (solo ella estaba sin aplicar).
      const otra = await aplicarMigraciones(c.propia.base.dueno, join(CARPETA, ".."), {
        permitirRetrasadas: true,
      });
      expect(otra.aplicadas).toEqual(["0121_punto_en_el_id_de_imagen.sql"]);
      expect(await valida("a.b")).toBe(true);
    } finally {
      await c.cerrar();
    }
  });
});
