import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  MAXIMO_DE_MEDIDAS_A_ELEGIR,
  MINIMO_DE_MEDIDAS_A_ELEGIR,
} from "../../src/modulos/catalogo/dominio/conjuntos";
import { grupoDeBase, opcionDeBase, precioDeBase, productoDeBase } from "./catalogo-apoyo";
import { crearBaseAparte } from "./entorno";
import { acepta, check, clave, conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import type { Intento, SesionDePrueba } from "./sesiones";
import { revertirElRenombre } from "./renombre-de-vidriera-apoyo";

/**
 * Migración 0189 (varias medidas por plato de lista de un combo): SQL directo con el rol de la aplicación sobre una base propia; cada caso corre en una transacción
 * que se deshace (`conAppDe`) y fuerza los disparadores diferidos con `SET CONSTRAINTS ALL IMMEDIATE`. Previene: un plato que ofrece una sola medida «a elegir»,
 * una medida fija y otras a elegir a la vez, una medida que no es de la variante de ese plato, una versión con medidas de menos o completada después, una unidad
 * vendida con una medida que la promoción no ofrece, cambiar o borrar lo guardado, ver lo de otra empresa y una reversión que borra datos.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const AHORA = "2026-12-15T12:00:00Z";
const PRECIO_DEL_COMBO = "1000";
const PRECIO_ID = randomUUID();

type Opcion = Readonly<{ opcion: string; version: string; grupo: string }>;

/** Lo que arma el dueño de la base en una empresa: la sección, el café con sus medidas (y una leche que no es medida), el jugo y el combo. */
async function prepararCafe(c: pg.Client, m: Mundo) {
  const bebidas = randomUUID();
  await c.query(
    "insert into seccion_de_vidriera (id, empresa_id, nombre, nombre_clave, orden) values ($1, $2, 'Bebidas', 'bebidas', 0)",
    [bebidas, m.empresa],
  );
  const cafe = await productoDeBase(c, m.empresa, { nombre: "Cafe" });
  const jugo = await productoDeBase(c, m.empresa, { nombre: "Jugo" });
  for (const x of [cafe, jugo]) {
    await c.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [x, bebidas]);
  }
  const combo = await productoDeBase(c, m.empresa, { nombre: "Combo", clase: "CONJUNTO" });
  await precioDeBase(c, {
    empresa: m.empresa,
    producto: combo,
    precio: PRECIO_DEL_COMBO,
    desde: AHORA,
  });
  const opciones = async (
    producto: string,
    clase: "VARIANTE" | "INCLUIDA",
    nombres: readonly string[],
  ): Promise<Opcion[]> => {
    const grupo = await grupoDeBase(c, m.empresa, producto, {
      clase,
      esTamano: clase === "VARIANTE",
      esObligatorio: true,
    });
    const salida: Opcion[] = [];
    for (const [orden, nombre] of nombres.entries()) {
      salida.push({
        ...(await opcionDeBase(c, m.empresa, producto, grupo, { nombre, orden })),
        grupo,
      });
    }
    return salida;
  };
  const [chico, mediano, grande] = (await opciones(cafe, "VARIANTE", [
    "Chico",
    "Mediano",
    "Grande",
  ])) as [Opcion, Opcion, Opcion];
  const [entera] = (await opciones(cafe, "INCLUIDA", ["Entera"])) as [Opcion];
  const [naranja] = (await opciones(jugo, "INCLUIDA", ["Naranja"])) as [Opcion];
  return { bebidas, cafe, jugo, combo, chico, mediano, grande, entera, naranja };
}

/** El contenido y la línea, con el rol de la aplicación dentro de una sesión de prueba. */
function sql(m: Mundo, d: Awaited<ReturnType<typeof prepararCafe>>) {
  const version = async (s: SesionDePrueba): Promise<Intento & { id: string }> => {
    const id = randomUUID();
    const r = await s.intentar(
      `insert into version_de_conjunto (id, empresa_id, producto_id, numero, componentes, creada_por, creada_en)
       values ($1, $2, $3, (select coalesce(max(v.numero), 0) + 1 from version_de_conjunto v where v.producto_id = $3), 1, $4, $5)`,
      [id, m.empresa, d.combo, m.persona, AHORA],
    );
    return { ...r, id };
  };
  const aElegir = (s: SesionDePrueba, v: string, candidatos: number) =>
    s.intentar(
      `insert into componente_de_conjunto (empresa_id, version_id, posicion, tipo, cantidad, seccion_de_vidriera_id, candidatos)
       values ($1, $2, 1, 'ELECCION_EN_SECCION', 1, $3, $4)`,
      [m.empresa, v, d.bebidas, candidatos],
    );
  const candidato = (
    s: SesionDePrueba,
    v: string,
    producto: string,
    orden: number,
    x: Partial<{ variante: string | null; medidas: number }> = {},
  ) =>
    s.intentar(
      `insert into candidato_de_componente (empresa_id, version_id, posicion, producto_id, orden, variante_opcion_id, opciones_predefinidas, medidas)
       values ($1, $2, 1, $3, $4, $5, 0, $6)`,
      [m.empresa, v, producto, orden, x.variante ?? null, x.medidas ?? 0],
    );
  const medida = (s: SesionDePrueba, v: string, producto: string, o: string, orden: number) =>
    s.intentar(
      `insert into medida_de_candidato (empresa_id, version_id, posicion, producto_id, variante_opcion_id, orden)
       values ($1, $2, 1, $3, $4, $5)`,
      [m.empresa, v, producto, o, orden],
    );
  /** Un lugar «a elegir» con el café que ofrece Chico y Mediano. */
  const cafeChicoOMediano = async (s: SesionDePrueba): Promise<string> => {
    const v = await version(s);
    acepta(v);
    acepta(await aElegir(s, v.id, 1));
    acepta(await candidato(s, v.id, d.cafe, 1, { medidas: 2 }));
    acepta(await medida(s, v.id, d.cafe, d.chico.opcion, 1));
    acepta(await medida(s, v.id, d.cafe, d.mediano.opcion, 2));
    return v.id;
  };
  return { version, aElegir, candidato, medida, cafeChicoOMediano };
}

describe.skipIf(base === null)(
  "migración 0189: varias medidas por plato de un combo (SQL directo)",
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let dueno: pg.Client;
    let m: Mundo;
    let otra: Mundo;
    let d: Awaited<ReturnType<typeof prepararCafe>>;
    let q: ReturnType<typeof sql>;

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
      m = await crearMundo(dueno);
      otra = await crearMundo(dueno);
      d = await prepararCafe(dueno, m);
      q = sql(m, d);
    });
    afterAll(async () => {
      await dueno.end();
      await propia.destruir();
    });

    const b = () => propia.base;
    const diferidos = (s: SesionDePrueba) => s.intentar("set constraints all immediate");

    it("los topes de la base son los del dominio (`conjuntos.ts`): una prueba falla si difieren", async () => {
      const { rows } = await dueno.query<{ d: string }>(
        "select pg_get_constraintdef(oid) as d from pg_constraint where conname = 'candidato_medidas_ck' and conrelid = 'candidato_de_componente'::regclass",
      );
      expect(rows[0]?.d).toBe(
        `CHECK (((medidas = 0) OR ((medidas >= ${MINIMO_DE_MEDIDAS_A_ELEGIR}) AND (medidas <= ${MAXIMO_DE_MEDIDAS_A_ELEGIR}))))`,
      );
    });

    it("M1: un plato con dos medidas para elegir, sin medida fija, confirma; lo guardado antes de 0189 (medida fija) sigue igual", async () => {
      await conAppDe(b(), m, async (s) => {
        await q.cafeChicoOMediano(s);
        acepta(await diferidos(s));
      });
      await conAppDe(b(), m, async (s) => {
        const v = await q.version(s);
        acepta(v);
        acepta(await q.aElegir(s, v.id, 1));
        acepta(await q.candidato(s, v.id, d.cafe, 1, { variante: d.mediano.opcion }));
        acepta(await diferidos(s));
      });
    });

    it("M1: una sola medida «a elegir», más de diez, o una fija junto con medidas a elegir no se guardan", async () => {
      await conAppDe(b(), m, async (s) => {
        const v = await q.version(s);
        acepta(v);
        acepta(await q.aElegir(s, v.id, 1));
        check(await q.candidato(s, v.id, d.cafe, 1, { medidas: 1 }), "candidato_medidas_ck");
        check(await q.candidato(s, v.id, d.cafe, 1, { medidas: 11 }), "candidato_medidas_ck");
        check(
          await q.candidato(s, v.id, d.cafe, 1, { variante: d.chico.opcion, medidas: 2 }),
          "candidato_medidas_sin_fija_ck",
        );
        // Sin medida fija y sin medidas para elegir, un plato con medidas sigue rechazado (C4 de 0181).
        check(await q.candidato(s, v.id, d.cafe, 1), "candidato_medida_no_fijada");
      });
    });

    it("M2: la medida ofrecida es de la variante de ESE plato, sin repetir y con orden de 1 a 10", async () => {
      await conAppDe(b(), m, async (s) => {
        const v = await q.version(s);
        acepta(v);
        acepta(await q.aElegir(s, v.id, 1));
        acepta(await q.candidato(s, v.id, d.cafe, 1, { medidas: 2 }));
        check(
          await q.medida(s, v.id, d.cafe, d.entera.opcion, 1),
          "medida_de_candidato_incoherente",
        );
        // Una opción de OTRO producto: el disparador (BEFORE) la rechaza antes de que la clave foránea (que es la segunda defensa) llegue a mirarla.
        check(
          await q.medida(s, v.id, d.cafe, d.naranja.opcion, 1),
          "medida_de_candidato_incoherente",
        );
        check(await q.medida(s, v.id, d.cafe, d.chico.opcion, 0), "medida_de_candidato_orden_ck");
        check(await q.medida(s, v.id, d.cafe, d.chico.opcion, 11), "medida_de_candidato_orden_ck");
        // Un plato que no es de la lista y cuya opción no es una medida: el disparador (BEFORE) lo rechaza antes que la clave foránea del candidato (segunda defensa).
        check(
          await q.medida(s, v.id, d.jugo, d.naranja.opcion, 1),
          "medida_de_candidato_incoherente",
        );
        acepta(await q.medida(s, v.id, d.cafe, d.chico.opcion, 1));
        clave(await q.medida(s, v.id, d.cafe, d.chico.opcion, 2), "medida_de_candidato_pkey");
        clave(await q.medida(s, v.id, d.cafe, d.mediano.opcion, 1), "medida_de_candidato_orden_uk");
        acepta(await q.medida(s, v.id, d.cafe, d.mediano.opcion, 2));
        acepta(await diferidos(s));
      });
    });

    it("M3: la versión trae EXACTAMENTE las medidas que declara cada plato, con órdenes 1..n, y no se completa después", async () => {
      const incompleta = async (armar: (s: SesionDePrueba, v: string) => Promise<void>) =>
        conAppDe(b(), m, async (s) => {
          const v = await q.version(s);
          acepta(v);
          acepta(await q.aElegir(s, v.id, 1));
          await armar(s, v.id);
          check(await diferidos(s), "conjunto_version_incompleta");
        });
      // Declara dos y trae una.
      await incompleta(async (s, v) => {
        acepta(await q.candidato(s, v, d.cafe, 1, { medidas: 2 }));
        acepta(await q.medida(s, v, d.cafe, d.chico.opcion, 1));
      });
      // Dos, pero con órdenes 1 y 3.
      await incompleta(async (s, v) => {
        acepta(await q.candidato(s, v, d.cafe, 1, { medidas: 2 }));
        acepta(await q.medida(s, v, d.cafe, d.chico.opcion, 1));
        acepta(await q.medida(s, v, d.cafe, d.mediano.opcion, 3));
      });
      // Un plato con medida fija no lleva medidas para elegir.
      await incompleta(async (s, v) => {
        acepta(await q.candidato(s, v, d.cafe, 1, { variante: d.grande.opcion }));
        acepta(await q.medida(s, v, d.cafe, d.chico.opcion, 1));
      });
      // Ya confirmada, no se le agrega una tercera.
      await conAppDe(b(), m, async (s) => {
        const v = await q.cafeChicoOMediano(s);
        acepta(await diferidos(s));
        // `SET CONSTRAINTS ALL IMMEDIATE` deja el cuadre inmediato el resto de la transacción: se vuelve a diferir para ver que lo rechaza AL CIERRE y no al insertar.
        acepta(await s.intentar("set constraints all deferred"));
        acepta(await q.medida(s, v, d.cafe, d.grande.opcion, 3));
        check(await diferidos(s), "conjunto_version_incompleta");
      });
    });

    it("M4: la unidad vendida lleva UNA de las medidas que el plato ofrece; otra medida o ninguna no se sella", async () => {
      await conAppDe(b(), m, async (s) => {
        const v = await q.cafeChicoOMediano(s);
        const cuenta = randomUUID();
        acepta(
          await s.intentar(
            "insert into cuenta_consumo (id, empresa_id, sucursal_id, abierta_por, abierta_en) values ($1, $2, $3, $4, $5)",
            [cuenta, m.empresa, m.sucursal, m.persona, AHORA],
          ),
        );
        acepta(
          await s.intentar(
            "update cuenta_consumo set ultima_posicion = 1, total_provisorio = $2 where id = $1",
            [cuenta, PRECIO_DEL_COMBO],
          ),
        );
        const linea = randomUUID();
        acepta(
          await s.intentar(
            `insert into linea_cuenta (id, empresa_id, cuenta_id, posicion, producto_id, descripcion, precio_id, origen_del_precio, precio_base,
                                     precio_unitario, cantidad, unidad_de_venta, paso_de_cantidad, alicuota, controla_stock, creada_por, creada_en)
           values ($1, $2, $3, 1, $4, 'Combo', $5, 'EMPRESA', $6, $6, '1', 'UNIDAD', '1', '21', false, $7, $8)`,
            [linea, m.empresa, cuenta, d.combo, PRECIO_ID, PRECIO_DEL_COMBO, m.persona, AHORA],
          ),
        );
        acepta(
          await s.intentar(
            "insert into linea_cuenta_conjunto (empresa_id, linea_id, producto_id, version_id) values ($1, $2, $3, $4)",
            [m.empresa, linea, d.combo, v],
          ),
        );
        const unidad = (o: Opcion | null) =>
          s.intentar(
            `insert into linea_cuenta_componente (empresa_id, linea_id, version_id, posicion, unidad, producto_id, descripcion, variante_opcion_id,
                                                variante_version_de_opcion_id, variante_nombre, precio_id, precio_de_lista, alicuota, opciones)
           values ($1, $2, $3, 1, 1, $4, 'Cafe', $5, $6, $7, $8, '500', '21', 0)`,
            [
              m.empresa,
              linea,
              v,
              d.cafe,
              o?.opcion ?? null,
              o?.version ?? null,
              o === null ? null : "Medida",
              PRECIO_ID,
            ],
          );
        check(await unidad(d.grande), "linea_de_conjunto_incoherente");
        check(await unidad(null), "linea_de_conjunto_incoherente");
        acepta(await unidad(d.mediano));
        acepta(await diferidos(s));
      });
    });

    it("solo inserción: nadie cambia ni borra una medida ofrecida (tampoco el dueño de la base) y nadie trunca", async () => {
      await conAppDe(b(), m, async (s) => {
        await q.cafeChicoOMediano(s);
        acepta(await s.confirmar());
      });
      await expect(dueno.query("update medida_de_candidato set orden = orden")).rejects.toThrow();
      await expect(dueno.query("delete from medida_de_candidato")).rejects.toThrow();
      await expect(dueno.query("truncate medida_de_candidato")).rejects.toThrow();
      await expect(
        dueno.query("update candidato_de_componente set medidas = medidas"),
      ).rejects.toThrow();
      await conAppDe(b(), m, async (s) => {
        expect((await s.intentar("update medida_de_candidato set orden = orden")).ok).toBe(false);
        expect((await s.intentar("delete from medida_de_candidato")).ok).toBe(false);
      });
    });

    it("aislamiento: otra empresa no ve las medidas ofrecidas ni puede usar el plato de ésta", async () => {
      await conAppDe(b(), m, async (s) => {
        const v = await q.cafeChicoOMediano(s);
        acepta(await diferidos(s));
        acepta(await s.confirmar());
        await conAppDe(b(), otra, async (o) => {
          const r = await o.intentar(
            "select count(*)::int as n from medida_de_candidato where version_id = $1",
            [v],
          );
          expect(r.ok ? r.rows[0]?.["n"] : null).toBe(0);
          const ajena = await o.intentar(
            `insert into medida_de_candidato (empresa_id, version_id, posicion, producto_id, variante_opcion_id, orden)
           values ($1, $2, 1, $3, $4, 3)`,
            [m.empresa, v, d.cafe, d.grande.opcion],
          );
          // No entra: la política de la fila lo corta (42501) o, antes, el disparador que no ve la opción de otra empresa (23514). Lo que importa es que no se escribe.
          expect(ajena.ok ? null : ajena.codigo).toMatch(/^(42501|23514)$/);
        });
        const quedan = await dueno.query<{ n: string }>(
          "select count(*)::text as n from medida_de_candidato where version_id = $1",
          [v],
        );
        expect(quedan.rows[0]?.n).toBe("2");
      });
    });

    describe("reversión", () => {
      const REVERSION = "reversiones/0189_revertir_medidas_de_un_plato_del_combo.sql";
      const MIGRACION = "0189_medidas_de_un_plato_del_combo.sql";
      // 0190 (lugares con platos de varias secciones) reemplaza cuerpos de 0189: se revierte antes y se vuelve a aplicar después.
      const REVERSION_DE_0190 =
        "reversiones/0190_revertir_lugares_con_platos_de_varias_secciones.sql";
      const MIGRACION_0190 = "0190_lugares_con_platos_de_varias_secciones.sql";
      const leer = (archivo: string) => readFile(join(CARPETA_DE_MIGRACIONES, archivo), "utf8");
      const foto = async (c: pg.Client): Promise<string> => {
        const tabla = await c.query(
          "select to_regclass('public.medida_de_candidato') is not null as hay",
        );
        const columna = await c.query(
          "select column_name from information_schema.columns where table_name = 'candidato_de_componente' and column_name = 'medidas'",
        );
        const restricciones = await c.query(
          "select conname from pg_constraint where conrelid = 'candidato_de_componente'::regclass order by 1",
        );
        const cuerpos = await c.query(
          `select proname, md5(prosrc) as h from pg_proc where pronamespace = 'public'::regnamespace
          and proname in ('conjunto_candidato_validar_alta', 'conjunto_version_cuadra', 'linea_componente_validar_alta', 'medida_de_candidato_validar_alta')
          order by 1`,
        );
        const privilegio = await c
          .query(
            "select has_column_privilege('pedernal_app', 'candidato_de_componente', 'medidas', 'INSERT') as puede",
          )
          .catch(() => ({ rows: [{ puede: false }] }));
        return JSON.stringify([
          tabla.rows,
          columna.rows,
          restricciones.rows,
          cuerpos.rows,
          privilegio.rows,
        ]);
      };

      it("sin datos deja la base como con 0181 (cuerpos de 0181 incluidos) y se vuelve a aplicar igual; repetirla avisa", async () => {
        const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
        const c = new pg.Client({ connectionString: aparte.base.dueno });
        await c.connect();
        await revertirElRenombre(c);
        try {
          const con = await foto(c);
          await c.query(await leer(REVERSION_DE_0190));
          await c.query(await leer(REVERSION));
          const sin = JSON.parse(await foto(c)) as unknown[][];
          expect(sin[0]).toEqual([{ hay: false }]);
          expect(sin[1]).toEqual([]);
          expect(JSON.stringify(sin[2])).not.toContain("medidas");
          expect(JSON.stringify(sin[3])).not.toContain("medida_de_candidato_validar_alta");
          expect(
            (await c.query("select 1 from public.migracion where nombre = $1", [MIGRACION]))
              .rowCount,
          ).toBe(0);
          // Los cuerpos que quedan son los de 0181, tal cual.
          const de0181 = await leer("0181_combos.sql");
          for (const funcion of [
            "conjunto_candidato_validar_alta",
            "conjunto_version_cuadra",
            "linea_componente_validar_alta",
          ]) {
            const { rows } = await c.query<{ src: string }>(
              "select prosrc as src from pg_proc where proname = $1",
              [funcion],
            );
            expect(de0181, funcion).toContain((rows[0]?.src ?? "no está").trim());
          }
          await c.query(await leer(REVERSION)).then(
            () => expect.unreachable("revertir sin la tabla tiene que avisar"),
            (error: unknown) => expect((error as { code?: string }).code).toBe("55000"),
          );
          await c.query(await leer(MIGRACION));
          await c.query(await leer(MIGRACION_0190));
          expect(await foto(c)).toBe(con);
        } finally {
          await c.end();
          await aparte.destruir();
        }
      });

      it("con un plato que ofrece varias medidas FRENA (55000) y no cambia nada", async () => {
        const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
        const c = new pg.Client({ connectionString: aparte.base.dueno });
        await c.connect();
        try {
          const mundo = await crearMundo(c);
          const datos = await prepararCafe(c, mundo);
          await conAppDe(aparte.base, mundo, async (s) => {
            await sql(mundo, datos).cafeChicoOMediano(s);
            acepta(await s.confirmar());
          });
          const antes = await foto(c);
          await c.query(await leer(REVERSION)).then(
            () => expect.unreachable("revertir con datos tiene que frenar"),
            (error: unknown) => expect((error as { code?: string }).code).toBe("55000"),
          );
          expect(await foto(c)).toBe(antes);
        } finally {
          await c.end();
          await aparte.destruir();
        }
      });
    });
  },
);
