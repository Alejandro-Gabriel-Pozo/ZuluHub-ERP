import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { BaseDePruebas } from "./global";
import { montarCatalogo, productoDeBase } from "./catalogo-apoyo";
import { comoPublico } from "./carta-publica-apoyo";
import {
  montarEnsayo,
  precioDeBase,
  type Catalogo,
  type Ensayo,
} from "./carta-publica-lectura-apoyo";
import { comoEmpresa, crearBaseAparte, crearEmpresaActiva, crearEntornoDePrueba } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { SesionDePrueba } from "./sesiones";
import { revertirElRenombre, sqlDeLaReversionDelRenombre } from "./renombre-de-vidriera-apoyo";

/**
 * 0174 (la marca «fuera de la carta», «hoy no ofrecemos esto») contra una base real. Solo AGREGA una columna con valor por defecto `false` y sus privilegios por columna, y AMPLÍA la política del rol público de
 * `producto` (0149). Lo que esta prueba fija: lo que ya existía conserva su significado (sin marca y con su `oculto` intacto), las dos marcas son INDEPENDIENTES en la misma fila (escribir una no pisa la otra),
 * la política del rol público esconde el producto fuera de la carta en la empresa o en SU sucursal (nunca por la marca de otro local), el rol público lee la columna y no la escribe, y la reversión FRENA con filas
 * encendidas y, sin ellas, deshace todo y se puede volver a aplicar. La paridad con el lector del código (que todavía no lee la marca) la fija la prueba del código que la use.
 * Previene: perder lo que alguien ya ocultó, que no ofrecer pise un «Ocultar» (o al revés) y que la base muestre en la carta pública un producto que el dueño decidió no ofrecer.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });
const NOMBRE = "0174_producto_fuera_de_la_carta.sql";
const REVERSION = "reversiones/0174_revertir_producto_fuera_de_la_carta.sql";

describe.skipIf(base === null)(
  "migración 0174: producto fuera de la carta — la política pública",
  () => {
    let c: Catalogo;
    let en: Ensayo;
    beforeAll(async () => {
      c = await montarCatalogo(base as BaseDePruebas);
      en = await montarEnsayo(c);
    });
    afterAll(async () => {
      await c.cerrar();
    });

    const productoNuevo = async (nombre: string): Promise<string> => {
      const id = await productoDeBase(c.dueno, en.e.empresa, { nombre });
      await c.dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
        id,
        en.secciones.postres,
      ]);
      await precioDeBase(c.dueno, {
        empresa: en.e.empresa,
        producto: id,
        precio: "100",
        desde: "2026-10-01T00:00:00Z",
      });
      return id;
    };
    const sucursalDe = (donde: "EMPRESA" | "S1" | "S2"): string | null =>
      donde === "EMPRESA" ? null : donde === "S1" ? en.e.sucursal : en.e.otraSucursal;
    const ve = async (codigo: string, producto: string): Promise<boolean> =>
      (
        await comoPublico<{ id: string }>(
          c.propia.base.publico,
          codigo,
          "select id from producto where id = $1",
          [producto],
        )
      ).length === 1;

    const CASOS: ReadonlyArray<{
      nombre: string;
      filas: ReadonlyArray<{ en: "EMPRESA" | "S1" | "S2"; oculto: boolean; fuera: boolean }>;
      veEnS1: boolean;
      veEnS2: boolean;
    }> = [
      {
        nombre: "fuera de la carta en toda la empresa: no se ve en ninguna",
        filas: [{ en: "EMPRESA", oculto: false, fuera: true }],
        veEnS1: false,
        veEnS2: false,
      },
      {
        nombre: "fuera de la carta solo en la sucursal 1: se ve en la 2",
        filas: [{ en: "S1", oculto: false, fuera: true }],
        veEnS1: false,
        veEnS2: true,
      },
      {
        nombre: "marca puesta y vuelta a ofrecer en la sucursal 1: se ve",
        filas: [{ en: "S1", oculto: false, fuera: false }],
        veEnS1: true,
        veEnS2: true,
      },
      {
        nombre:
          "fuera en la empresa y «vuelto a ofrecer» en la sucursal 1: sigue fuera (un local no ofrece lo que la empresa saca)",
        filas: [
          { en: "EMPRESA", oculto: false, fuera: true },
          { en: "S1", oculto: false, fuera: false },
        ],
        veEnS1: false,
        veEnS2: false,
      },
      {
        nombre: "oculto (0049) y fuera a la vez en la sucursal 2: sigue sin verse en la 2",
        filas: [{ en: "S2", oculto: true, fuera: true }],
        veEnS1: true,
        veEnS2: false,
      },
      {
        nombre: "oculto sin marca: sigue sin verse (lo de 0149 no cambia)",
        filas: [{ en: "EMPRESA", oculto: true, fuera: false }],
        veEnS1: false,
        veEnS2: false,
      },
    ];

    it.each(CASOS)("$nombre", async (caso) => {
      const producto = await productoNuevo(`Postre fuera ${CASOS.indexOf(caso) + 1}`);
      for (const f of caso.filas) {
        await c.dueno.query(
          "insert into disponibilidad_de_producto (empresa_id, producto_id, sucursal_id, oculto, fuera_de_vidriera, actualizado_en) values ($1, $2, $3, $4, $5, now())",
          [en.e.empresa, producto, sucursalDe(f.en), f.oculto, f.fuera],
        );
      }
      expect(await ve(en.carta1.codigo, producto), "sucursal 1").toBe(caso.veEnS1);
      expect(await ve(en.carta2.codigo, producto), "sucursal 2").toBe(caso.veEnS2);
    });
  },
);

describe.skipIf(base === null)(
  "migración 0174: producto fuera de la carta — la columna y su reversión",
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let entorno: ReturnType<typeof crearEntornoDePrueba>;
    let dueno: pg.Client;
    let empresa: string;
    let sql: { migracion: string; reversion: string };

    const comoApp = (e: string) =>
      SesionDePrueba.abrir(propia.base, "pedernal_app", comoEmpresa(e as never));
    /** Corre una sentencia como la aplicación de esa empresa; devuelve cuántas filas tocó o el error (`codigo:restriccion`). */
    const intentar = async (texto: string, p: unknown[] = []): Promise<number | string> => {
      const s = await comoApp(empresa);
      try {
        const r = await s.intentar(texto, p);
        if (!r.ok) return `${r.codigo}:${r.restriccion ?? ""}`;
        await s.confirmar();
        return r.filas;
      } finally {
        await s.cerrar();
      }
    };
    const corrida = async (cliente: pg.Client, texto: string): Promise<void> => {
      await cliente.query("BEGIN");
      try {
        await cliente.query(texto);
        await cliente.query("COMMIT");
      } catch (e) {
        await cliente.query("ROLLBACK");
        throw e;
      }
    };
    const fila = async (producto: string, sucursal: string | null = null) =>
      (
        await dueno.query<{ oculto: boolean; fuera_de_vidriera: boolean }>(
          "select oculto, fuera_de_vidriera from disponibilidad_de_producto where producto_id = $1 and sucursal_id is not distinct from $2",
          [producto, sucursal],
        )
      ).rows;

    beforeAll(async () => {
      propia = await crearBaseAparte(base as BaseDePruebas);
      entorno = crearEntornoDePrueba(propia.base, 4);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
      empresa = (await crearEmpresaActiva(entorno)).empresa;
      sql = {
        migracion: await readFile(join(CARPETA_DE_MIGRACIONES, NOMBRE), "utf8"),
        reversion: await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8"),
      };
    });
    afterAll(async () => {
      await dueno.end();
      await entorno.cerrar();
      await propia.destruir();
    });

    it("lo que ya existía conserva su significado: sin marca y con su `oculto` intacto (se revierte, se carga y se vuelve a aplicar)", async () => {
      const limpia = await crearBaseAparte(base as BaseDePruebas);
      const otro = new pg.Client({ connectionString: limpia.base.dueno });
      await otro.connect();
      const ent = crearEntornoDePrueba(limpia.base, 2);
      try {
        const e = (await crearEmpresaActiva(ent)).empresa;
        await revertirElRenombre(otro);
        await corrida(otro, sql.reversion);
        const oculto = await productoDeBase(otro, e, { nombre: "Ya oculto" });
        const visible = await productoDeBase(otro, e, { nombre: "Ya mostrado" });
        for (const [p, o] of [
          [oculto, true],
          [visible, false],
        ] as const) {
          await otro.query(
            "insert into disponibilidad_de_producto (empresa_id, producto_id, sucursal_id, oculto, actualizado_en) values ($1, $2, null, $3, now())",
            [e, p, o],
          );
        }
        await corrida(otro, sql.migracion);
        const leidas = await otro.query<{
          producto_id: string;
          oculto: boolean;
          fuera_de_carta: boolean;
        }>(
          "select producto_id, oculto, fuera_de_carta from disponibilidad_de_producto where empresa_id = $1",
          [e],
        );
        const porProducto = new Map(leidas.rows.map((r) => [r.producto_id, r]));
        expect(porProducto.get(oculto)).toMatchObject({ oculto: true, fuera_de_carta: false });
        expect(porProducto.get(visible)).toMatchObject({ oculto: false, fuera_de_carta: false });
      } finally {
        await ent.cerrar();
        await otro.end();
        await limpia.destruir();
      }
    });

    it("las dos marcas son independientes: la aplicación escribe una sin pisar la otra y el alta exige `oculto`", async () => {
      const p = await productoDeBase(dueno, empresa, { nombre: "Independiente" });
      expect(
        await intentar(
          "insert into disponibilidad_de_producto (empresa_id, producto_id, sucursal_id, oculto, fuera_de_vidriera, actualizado_en) values ($1, $2, null, false, true, now())",
          [empresa, p],
        ),
      ).toBe(1);
      expect(await fila(p)).toEqual([{ oculto: false, fuera_de_vidriera: true }]);
      // Ocultar (la marca de 0043) sobre la misma fila: toca solo `oculto`.
      expect(
        await intentar(
          "update disponibilidad_de_producto set oculto = true where producto_id = $1",
          [p],
        ),
      ).toBe(1);
      expect(await fila(p)).toEqual([{ oculto: true, fuera_de_vidriera: true }]);
      // Volver a ofrecer: toca solo `fuera_de_vidriera`.
      expect(
        await intentar(
          "update disponibilidad_de_producto set fuera_de_vidriera = false where producto_id = $1",
          [p],
        ),
      ).toBe(1);
      expect(await fila(p)).toEqual([{ oculto: true, fuera_de_vidriera: false }]);
      // El código anterior (que no manda la columna nueva) sigue andando: queda en false.
      const q = await productoDeBase(dueno, empresa, { nombre: "Sin la columna" });
      expect(
        await intentar(
          "insert into disponibilidad_de_producto (empresa_id, producto_id, sucursal_id, oculto, actualizado_en) values ($1, $2, null, true, now())",
          [empresa, q],
        ),
      ).toBe(1);
      expect(await fila(q)).toEqual([{ oculto: true, fuera_de_vidriera: false }]);
      // Sin `oculto` el alta falla (NOT NULL, sin valor por defecto): la fila nueva tiene que mandarlo.
      const r = await productoDeBase(dueno, empresa, { nombre: "Sin oculto" });
      expect(
        await intentar(
          "insert into disponibilidad_de_producto (empresa_id, producto_id, sucursal_id, fuera_de_vidriera, actualizado_en) values ($1, $2, null, true, now())",
          [empresa, r],
        ),
      ).toMatch(/^23502/);
    });

    it("el rol público lee la columna y no la escribe; la aplicación la escribe", async () => {
      const r = await dueno.query<{ s: boolean; u: boolean; i: boolean; au: boolean; ai: boolean }>(
        `select has_column_privilege('pedernal_publico', 'public.disponibilidad_de_producto', 'fuera_de_vidriera', 'SELECT') as s,
              has_column_privilege('pedernal_publico', 'public.disponibilidad_de_producto', 'fuera_de_vidriera', 'UPDATE') as u,
              has_column_privilege('pedernal_publico', 'public.disponibilidad_de_producto', 'fuera_de_vidriera', 'INSERT') as i,
              has_column_privilege('pedernal_app', 'public.disponibilidad_de_producto', 'fuera_de_vidriera', 'UPDATE') as au,
              has_column_privilege('pedernal_app', 'public.disponibilidad_de_producto', 'fuera_de_vidriera', 'INSERT') as ai`,
      );
      expect(r.rows[0]).toEqual({ s: true, u: false, i: false, au: true, ai: true });
    });

    it("la reversión FRENA si hay productos fuera de la carta y no cambia nada", async () => {
      const p = await productoDeBase(dueno, empresa, { nombre: "Fuera" });
      await dueno.query(
        "insert into disponibilidad_de_producto (empresa_id, producto_id, sucursal_id, oculto, fuera_de_vidriera, actualizado_en) values ($1, $2, null, false, true, now())",
        [empresa, p],
      );
      await expect(
        corrida(dueno, (await sqlDeLaReversionDelRenombre()) + sql.reversion),
      ).rejects.toThrow(/productos fuera de la carta: no se revierte/);
      expect(await fila(p)).toEqual([{ oculto: false, fuera_de_vidriera: true }]);
    });

    it("sin productos fuera de la carta la reversión deshace todo (columna, privilegios y política), se repite con aviso y se vuelve a aplicar; aplicarla dos veces se frena", async () => {
      const limpia = await crearBaseAparte(base as BaseDePruebas);
      const otro = new pg.Client({ connectionString: limpia.base.dueno });
      await otro.connect();
      await revertirElRenombre(otro);
      const columna = async () =>
        (
          await otro.query(
            "select 1 from information_schema.columns where table_name = 'disponibilidad_de_producto' and column_name = 'fuera_de_carta'",
          )
        ).rowCount;
      const politica = async () =>
        (
          await otro.query<{ qual: string }>(
            "select qual from pg_policies where policyname = 'producto_publico_de_carta'",
          )
        ).rows[0]?.qual ?? "";
      try {
        expect(await columna()).toBe(1);
        expect(await politica()).toContain("fuera_de_carta");
        await corrida(otro, sql.reversion);
        expect(await columna()).toBe(0);
        expect(await politica()).not.toContain("fuera_de_carta");
        expect(
          (await otro.query("select 1 from migracion where nombre = $1", [NOMBRE])).rowCount,
        ).toBe(0);
        await expect(corrida(otro, sql.reversion)).rejects.toThrow(/0174 no está aplicada/);
        await corrida(otro, sql.migracion);
        expect(await columna()).toBe(1);
        expect(await politica()).toContain("fuera_de_carta");
        await expect(corrida(otro, sql.migracion)).rejects.toThrow(/la columna ya existe/);
      } finally {
        await otro.end();
        await limpia.destruir();
      }
    });
  },
);
