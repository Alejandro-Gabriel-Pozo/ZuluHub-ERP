import { readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { aplicarMigraciones } from "../../src/adaptadores/postgres/migraciones";
import { personaId } from "../../src/primitivas/identificadores/marca";
import { agregarLineaConPeriodoEnTx } from "../../src/modulos/ventas/publico";
import {
  montarVentas,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";

/**
 * 0165: la migración del período y el encuadre del renglón y su reversión, sobre una base real. La reversión es DESTRUCTIVA si hay renglones con período: frena sin confirmación
 * explícita, con confirmación los borra, y sin datos pasa sola; en los dos casos devuelve el disparador de cambio al de 0055 y se puede volver a aplicar la migración.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const CARPETA = join(import.meta.dirname, "../../migraciones");
const NOMBRE = "0165_periodo_y_encuadre_en_el_renglon.sql";
/**
 * Migraciones posteriores a 0165 que están aplicadas encima: el ejecutor rechaza volver a aplicar 0165 con una posterior ya registrada, así que se bajan antes (en orden inverso) y se vuelven a subir después. Se toman de la carpeta
 * (todas las de número mayor, con su reversión `NNNN_revertir_...`) y no una por una: la próxima migración no rompe esta prueba.
 */
const POSTERIORES = readdirSync(CARPETA)
  .filter((nombre) => /^\d{4}_[a-z0-9_]+\.sql$/.test(nombre) && Number(nombre.slice(0, 4)) > 165)
  .sort()
  .reverse()
  .map((nombre) => ({ nombre, reversion: nombre.replace(/^(\d{4})_/, "$1_revertir_") }));

describe.skipIf(base === null)(
  "0165: período y encuadre del renglón, migración y reversión",
  () => {
    let m: MundoDeVentas;
    let e: EscenarioDeVentas;
    let reversion: string;

    beforeAll(async () => {
      if (base === null) return;
      m = await montarVentas(base);
      e = await m.escenario();
      reversion = await readFile(
        join(CARPETA, "reversiones/0165_revertir_periodo_y_encuadre_en_el_renglon.sql"),
        "utf8",
      );
    });
    afterAll(async () => {
      if (base !== null) await m.cerrar();
    });

    const columnas = async () =>
      (
        await m.filas<{ column_name: string }>(
          "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'linea_cuenta' and column_name in ('periodo_desde', 'periodo_hasta', 'encuadre') order by column_name",
        )
      ).map((f) => f.column_name);
    const revertir = async (
      confirmar: boolean,
    ): Promise<{ ok: true } | { ok: false; codigo: string; mensaje: string }> => {
      await m.dueno.query("begin");
      try {
        if (confirmar) await m.dueno.query("set local pedernal.confirmar_reversion = 'SI'");
        await m.dueno.query(reversion);
        await m.dueno.query("commit");
        return { ok: true };
      } catch (error) {
        await m.dueno.query("rollback");
        const x = error as { code?: string; message?: string };
        return { ok: false, codigo: x.code ?? "?", mensaje: x.message ?? "" };
      }
    };

    it("la migración quedó registrada y agregó las tres columnas nulas, sin valor por defecto", async () => {
      expect(await columnas()).toEqual(["encuadre", "periodo_desde", "periodo_hasta"]);
      expect(
        await m.contar("select count(*) as n from migracion where nombre = $1", [NOMBRE]),
      ).toBe(1);
      const defectos = await m.filas<{ column_default: string | null; is_nullable: string }>(
        "select column_default, is_nullable from information_schema.columns where table_name = 'linea_cuenta' and column_name in ('periodo_desde', 'periodo_hasta', 'encuadre')",
      );
      for (const d of defectos) expect(d).toEqual({ column_default: null, is_nullable: "YES" });
    });

    it("la reversión FRENA con un renglón con período (sin confirmación no pierde nada); con la confirmación los borra; la migración se puede volver a aplicar", async () => {
      const cuenta = nuevoId();
      valorDe(await m.casos.abrirCuenta(e.gerente, { cuentaId: cuenta, sucursalId: e.sucursal }));
      const linea = nuevoId();
      valorDe(
        await m.entorno.ejecutar({ contexto: e.gerente, reintentos: 20 }, (tx) =>
          agregarLineaConPeriodoEnTx(tx, e.gerente, personaId(e.gerente.personaId as string), {
            cuentaId: cuenta,
            lineaId: linea,
            productoId: e.producto,
            opcionIds: [],
            cantidad: "1",
            periodo: { desde: "2026-12-10", hasta: "2026-12-13" },
            encuadre: "HOSPEDAJE",
          }),
        ),
      );

      const frenada = await revertir(false);
      expect(frenada).toMatchObject({ ok: false, codigo: "55000" });
      expect(frenada.ok ? "" : frenada.mensaje).toContain("1 líneas");
      expect(await columnas()).toEqual(["encuadre", "periodo_desde", "periodo_hasta"]);
      expect(
        (
          await m.filas(
            "select periodo_desde::text as d, encuadre from linea_cuenta where id = $1",
            [linea],
          )
        )[0],
      ).toEqual({ d: "2026-12-10", encuadre: "HOSPEDAJE" });

      expect(await revertir(true)).toEqual({ ok: true });
      expect(await columnas()).toEqual([]);
      expect(
        await m.contar("select count(*) as n from migracion where nombre = $1", [NOMBRE]),
      ).toBe(0);
      // El disparador de cambio es el de 0055: una línea sigue sin editarse (el código nuevo ya no corre contra esta base: se bajó antes, como dice la reversión).
      await m.dueno.query("begin");
      await expect(
        m.dueno.query("update linea_cuenta set cantidad = 2 where id = $1", [linea]),
      ).rejects.toMatchObject({
        code: "23514",
        constraint: "linea_inmutable",
      });
      await m.dueno.query("rollback");

      // Las posteriores se bajan primero (sin datos de importación, pasan solas).
      for (const x of POSTERIORES) {
        await m.dueno.query("begin");
        await m.dueno.query(await readFile(join(CARPETA, "reversiones", x.reversion), "utf8"));
        await m.dueno.query("commit");
      }

      // Sin datos con período la reversión pasa sola y repetirla no cambia nada.
      expect(await revertir(false)).toEqual({ ok: true });
      expect(await revertir(false)).toEqual({ ok: true });

      // Y la migración vuelve a aplicarse (la reversión borró su fila del registro), seguida de las posteriores.
      const vuelta = await aplicarMigraciones(m.propia.base.dueno, CARPETA);
      expect(vuelta.aplicadas).toEqual([NOMBRE, ...POSTERIORES.map((x) => x.nombre).reverse()]);
      expect(await columnas()).toEqual(["encuadre", "periodo_desde", "periodo_hasta"]);
    });
  },
);
