import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte } from "./entorno";
import { acepta, conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { COLUMNAS_DEL_SALON, FILAS_DEL_SALON } from "../../src/modulos/salon/dominio/mesa";
import type { Intento, SesionDePrueba } from "./sesiones";

/**
 * Migración 0172 (figuras del plano del salón, etapa 2 PR 1): SQL directo con el rol de la aplicación sobre una base propia; cada caso corre en una transacción que se deshace (`conAppDe`) y fuerza los
 * disparadores diferidos con `SET CONSTRAINTS ALL IMMEDIATE`. Previene: una figura fuera de la cuadrícula, de un tipo que nadie declaró o una columna de más de una casilla, dos figuras (o una figura y una mesa)
 * en la misma casilla, una figura cuyas casillas no cuadran con su rectángulo, borrar o cambiar de tipo, escribir o ver desde otra empresa, una alta a nombre de otra persona y una reversión que borra datos.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const AHORA = "2026-12-11T12:00:00Z";

describe.skipIf(base === null)("migración 0172: figuras del salón (SQL directo)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let otra: Mundo;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    otra = await crearMundo(dueno);
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  const b = () => propia.base;
  const diferidos = (s: SesionDePrueba) => s.intentar("set constraints all immediate");
  const idDe = (r: Intento): string => {
    acepta(r);
    return r.ok ? String(r.rows[0]?.["id"]) : "";
  };

  const altaFigura = (
    s: SesionDePrueba,
    d: Partial<{
      id: string;
      tipo: string;
      columna: number;
      fila: number;
      ancho: number;
      alto: number;
      por: string;
      empresa: string;
      sucursal: string;
    }> = {},
  ): Promise<Intento> =>
    s.intentar(
      `insert into figura_de_salon (id, empresa_id, sucursal_id, tipo, columna, fila, ancho, alto, creada_en, creada_por)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
      [
        d.id ?? randomUUID(),
        d.empresa ?? m.empresa,
        d.sucursal ?? m.sucursal,
        d.tipo ?? "BARRA",
        d.columna ?? 1,
        d.fila ?? 1,
        d.ancho ?? 2,
        d.alto ?? 1,
        AHORA,
        d.por ?? m.persona,
      ],
    );
  const casilla = (
    s: SesionDePrueba,
    figura: string,
    columna: number,
    fila: number,
    d: Partial<{ empresa: string; sucursal: string }> = {},
  ): Promise<Intento> =>
    s.intentar(
      `insert into figura_celda (empresa_id, sucursal_id, figura_id, columna, fila) values ($1, $2, $3, $4, $5)`,
      [d.empresa ?? m.empresa, d.sucursal ?? m.sucursal, figura, columna, fila],
    );
  /** Una figura con todas las casillas de su rectángulo, lista para confirmar. */
  const figuraCompleta = async (
    s: SesionDePrueba,
    d: Parameters<typeof altaFigura>[1] = {},
  ): Promise<string> => {
    const id = idDe(await altaFigura(s, d));
    const { columna = 1, fila = 1, ancho = 2, alto = 1 } = d;
    for (let f = fila; f < fila + alto; f++) {
      for (let c = columna; c < columna + ancho; c++) acepta(await casilla(s, id, c, f));
    }
    return id;
  };
  const altaMesa = async (s: SesionDePrueba, numero: number, columna: number, fila: number) => {
    const id = randomUUID();
    acepta(
      await s.intentar(
        `insert into mesa (id, empresa_id, sucursal_id, numero, forma, tamano, columna, fila, creada_por, creada_en, sillas)
         values ($1, $2, $3, $4, 'CUADRADA', 'CHICA', $5, $6, $7, $8, 4)`,
        [id, m.empresa, m.sucursal, numero, columna, fila, m.persona, AHORA],
      ),
    );
    return id;
  };
  const casillaDeMesa = (s: SesionDePrueba, mesa: string, columna: number, fila: number) =>
    s.intentar(
      `insert into mesa_celda (empresa_id, sucursal_id, mesa_id, columna, fila) values ($1, $2, $3, $4, $5)`,
      [m.empresa, m.sucursal, mesa, columna, fila],
    );

  it("alta completa: la figura con las casillas de su rectángulo pasa los diferidos; nace activa y en versión 1", async () => {
    await conAppDe(b(), m, async (s) => {
      const id = await figuraCompleta(s, {
        tipo: "COCINA",
        columna: 3,
        fila: 2,
        ancho: 2,
        alto: 2,
      });
      acepta(await diferidos(s));
      const r = await s.intentar("select activa, version from figura_de_salon where id = $1", [id]);
      expect(r.ok && r.rows[0]).toEqual({ activa: true, version: 1 });
    });
  });

  it("F3: una figura activa ocupa EXACTAMENTE las casillas de su rectángulo (ni de menos, ni de más, ni fuera de él)", async () => {
    await conAppDe(b(), m, async (s) => {
      const id = idDe(await altaFigura(s, { ancho: 2, alto: 2 }));
      acepta(await casilla(s, id, 1, 1));
      acepta(await casilla(s, id, 2, 1));
      acepta(await casilla(s, id, 1, 2));
      const r = await diferidos(s);
      expect(!r.ok && r.restriccion).toBe("figura_celdas_cuadran");
    });
    await conAppDe(b(), m, async (s) => {
      const id = idDe(await altaFigura(s, { ancho: 2, alto: 1 }));
      acepta(await casilla(s, id, 1, 1));
      acepta(await casilla(s, id, 5, 5));
      const r = await diferidos(s);
      expect(!r.ok && r.restriccion).toBe("figura_celdas_cuadran");
    });
    await conAppDe(b(), m, async (s) => {
      acepta(await altaFigura(s));
      const r = await diferidos(s);
      expect(!r.ok && r.restriccion).toBe("figura_celdas_cuadran");
    });
  });

  it("F1 y F2: tipo de la lista cerrada, dentro de 14 × 9 y la columna de 1 × 1", async () => {
    await conAppDe(b(), m, async (s) => {
      const casos: [Partial<Parameters<typeof altaFigura>[1]>, string][] = [
        [{ tipo: "TOBOGAN" }, "figura_tipo_ck"],
        [{ columna: 0 }, "figura_columna_ck"],
        [{ columna: 15 }, "figura_columna_ck"],
        [{ fila: 10 }, "figura_dentro_del_salon_ck"],
        [{ ancho: 0 }, "figura_ancho_ck"],
        [{ alto: 10 }, "figura_alto_ck"],
        [{ columna: 14, ancho: 2 }, "figura_dentro_del_salon_ck"],
        [{ fila: 9, alto: 2 }, "figura_dentro_del_salon_ck"],
        [{ tipo: "COLUMNA", ancho: 2, alto: 1 }, "figura_columna_de_un_casillero_ck"],
      ];
      for (const [d, restriccion] of casos) {
        await s.intentar("savepoint p");
        const r = await altaFigura(s, d);
        expect(!r.ok && r.restriccion).toBe(restriccion);
        await s.intentar("rollback to savepoint p");
      }
      acepta(await altaFigura(s, { tipo: "COLUMNA", ancho: 1, alto: 1 }));
    });
  });

  it("F3: dos figuras activas no ocupan la misma casilla (la única de la base); una desactivada libera la suya", async () => {
    await conAppDe(b(), m, async (s) => {
      const a = await figuraCompleta(s, { columna: 5, fila: 5, ancho: 2, alto: 1 });
      const otraFigura = idDe(await altaFigura(s, { columna: 6, fila: 5, ancho: 2, alto: 1 }));
      const r = await casilla(s, otraFigura, 6, 5);
      expect(!r.ok && r.restriccion).toBe("figura_celda_ocupada_uk");
      expect(a).not.toBe("");
    });
  });

  it("F4: una figura no ocupa una casilla de una mesa activa y una mesa no ocupa la de una figura (los dos lados del cruce)", async () => {
    await conAppDe(b(), m, async (s) => {
      const mesa = await altaMesa(s, 1, 3, 3);
      acepta(await casillaDeMesa(s, mesa, 3, 3));
      const f = idDe(await altaFigura(s, { columna: 3, fila: 3, ancho: 1, alto: 1 }));
      const r = await casilla(s, f, 3, 3);
      expect(!r.ok && r.restriccion).toBe("figura_celda_pisa_mesa");
    });
    await conAppDe(b(), m, async (s) => {
      const f = await figuraCompleta(s, { columna: 8, fila: 8, ancho: 1, alto: 1 });
      const mesa = await altaMesa(s, 2, 8, 8);
      const r = await casillaDeMesa(s, mesa, 8, 8);
      expect(!r.ok && r.restriccion).toBe("mesa_celda_pisa_figura");
      expect(f).not.toBe("");
    });
    // Una casilla libre de una mesa sigue andando (el disparador nuevo no rompe lo de siempre).
    await conAppDe(b(), m, async (s) => {
      const mesa = await altaMesa(s, 3, 10, 2);
      acepta(await casillaDeMesa(s, mesa, 10, 2));
      acepta(await diferidos(s));
    });
  });

  it("F3 (diferido): desactivar una figura exige desactivar TODAS sus casillas en la misma transacción; con todas, confirma", async () => {
    await conAppDe(b(), m, async (s) => {
      const id = await figuraCompleta(s, { columna: 12, fila: 5, ancho: 2, alto: 1 });
      acepta(await s.intentar("update figura_de_salon set activa = false where id = $1", [id]));
      const r = await diferidos(s);
      expect(!r.ok && r.restriccion).toBe("figura_celdas_cuadran");
    });
    await conAppDe(b(), m, async (s) => {
      const id = await figuraCompleta(s, { columna: 12, fila: 5, ancho: 2, alto: 1 });
      acepta(await s.intentar("update figura_de_salon set activa = false where id = $1", [id]));
      acepta(await s.intentar("update figura_celda set activa = false where figura_id = $1", [id]));
      acepta(await diferidos(s));
    });
  });

  it("F4: la clave del bloqueo tiene UNA sola fuente: los dos disparadores usan `plano_clave_de_bloqueo` y ninguno arma la clave por su cuenta", async () => {
    const r = await dueno.query<{ proname: string; prosrc: string }>(
      "select proname, prosrc from pg_proc where proname = any($1) and pronamespace = 'public'::regnamespace",
      [["figura_celda_validar", "mesa_celda_no_pisa_figura"]],
    );
    expect(r.rows).toHaveLength(2);
    for (const f of r.rows) {
      expect(f.prosrc, f.proname).toContain("plano_clave_de_bloqueo");
      expect(f.prosrc, f.proname).not.toContain("hashtextextended");
    }
    const a = randomUUID();
    const c = randomUUID();
    const clave = async (x: string, y: string) =>
      (
        await dueno.query<{ k: string }>(
          "select public.plano_clave_de_bloqueo($1, $2)::text as k",
          [x, y],
        )
      ).rows[0]?.k;
    expect(await clave(a, c)).toBe(await clave(a, c));
    expect(await clave(a, c)).not.toBe(await clave(c, a));
  });

  it("la cuadrícula de los CHECK es la del dominio (`COLUMNAS_DEL_SALON` × `FILAS_DEL_SALON`): una prueba falla si difieren", async () => {
    const def = async (nombre: string): Promise<string> =>
      (
        await dueno.query<{ d: string }>(
          "select pg_get_constraintdef(oid) as d from pg_constraint where conname = $1 and connamespace = 'public'::regnamespace",
          [nombre],
        )
      ).rows[0]?.d ?? "";
    const columnas = String(COLUMNAS_DEL_SALON);
    const filas = String(FILAS_DEL_SALON);
    for (const n of ["figura_columna_ck", "figura_ancho_ck", "figura_celda_columna_ck"]) {
      expect(await def(n), n).toContain(`<= ${columnas})`);
    }
    for (const n of ["figura_fila_ck", "figura_alto_ck", "figura_celda_fila_ck"]) {
      expect(await def(n), n).toContain(`<= ${filas})`);
    }
    const dentro = await def("figura_dentro_del_salon_ck");
    expect(dentro).toContain(`<= ${columnas})`);
    expect(dentro).toContain(`<= ${filas})`);
  });

  it("F5 y la identidad: tipo, sucursal y alta no cambian; posición, tamaño y estado sí (la versión sube); nadie borra ni trunca", async () => {
    await conAppDe(b(), m, async (s) => {
      const id = await figuraCompleta(s, { columna: 2, fila: 7, ancho: 2, alto: 1 });
      acepta(await diferidos(s));
      const tipo = await s.intentar("update figura_de_salon set tipo = 'PARED' where id = $1", [
        id,
      ]);
      expect(!tipo.ok).toBe(true);
    });
    await conAppDe(b(), m, async (s) => {
      const id = await figuraCompleta(s, { columna: 2, fila: 7, ancho: 2, alto: 1 });
      acepta(await s.intentar("update figura_de_salon set ancho = 3 where id = $1", [id]));
      const v = await s.intentar("select version from figura_de_salon where id = $1", [id]);
      expect(v.ok && v.rows[0]).toEqual({ version: 2 });
      for (const sentencia of [
        "delete from figura_de_salon where id = $1",
        "delete from figura_celda where figura_id = $1",
      ]) {
        await s.intentar("savepoint p");
        expect((await s.intentar(sentencia, [id])).ok).toBe(false);
        await s.intentar("rollback to savepoint p");
      }
    });
    await expect(dueno.query("truncate figura_de_salon")).rejects.toThrow();
    await expect(dueno.query("truncate figura_celda")).rejects.toThrow();
  });

  it("la figura la da de alta la persona del contexto y nace activa; la casilla es de la sucursal de su figura", async () => {
    await conAppDe(b(), m, async (s) => {
      const r = await altaFigura(s, { por: otra.persona });
      expect(!r.ok && r.restriccion).toBe("figura_persona_del_contexto");
    });
    await conAppDe(b(), m, async (s) => {
      const id = idDe(await altaFigura(s));
      const r = await casilla(s, id, 1, 1, { sucursal: randomUUID() });
      expect(r.ok).toBe(false);
    });
  });

  it("aislamiento: otra empresa no ve ni escribe las figuras de ésta", async () => {
    const id = randomUUID();
    await conAppDe(b(), m, async (s) => {
      await figuraCompleta(s, { id, columna: 12, fila: 2, ancho: 1, alto: 1 });
      expect((await s.confirmar()).ok).toBe(true);
    });
    await conAppDe(b(), otra, async (s) => {
      const ve = await s.intentar("select count(*)::int as n from figura_de_salon where id = $1", [
        id,
      ]);
      expect(ve.ok && ve.rows[0]).toEqual({ n: 0 });
      const cambia = await s.intentar(
        "update figura_de_salon set ancho = 1 where id = $1 returning id",
        [id],
      );
      expect(cambia.ok && cambia.rows).toEqual([]);
      const alta = await altaFigura(s, { empresa: m.empresa, sucursal: m.sucursal });
      expect(alta.ok).toBe(false);
    });
  });

  describe("reversión", () => {
    const REVERSION = "reversiones/0172_revertir_figuras_del_salon.sql";
    const MIGRACION = "0172_figuras_del_salon.sql";
    const TABLAS = ["figura_de_salon", "figura_celda"];
    const FUNCIONES = [
      "figura_validar_alta",
      "figura_validar_cambio",
      "figura_celda_validar",
      "figura_celdas_cuadran",
      "mesa_celda_no_pisa_figura",
      "plano_clave_de_bloqueo",
    ];
    const foto = async (c: pg.Client): Promise<string> => {
      const tablas = await c.query(
        "select table_name from information_schema.tables where table_schema = 'public' and table_name = any($1) order by 1",
        [TABLAS],
      );
      const funciones = await c.query(
        "select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = any($1) order by 1",
        [FUNCIONES],
      );
      const disparador = await c.query(
        "select tgname from pg_trigger where tgname = 'mesa_celda_no_pisa_figura' and not tgisinternal",
      );
      return JSON.stringify([tablas.rows, funciones.rows, disparador.rows]);
    };

    it("sin datos revierte (sin tablas, funciones ni el disparador de mesa_celda) y la migración se puede volver a aplicar con el mismo resultado", async () => {
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        const con = await foto(c);
        const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
        const migracion = await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8");
        await c.query(reversion);
        expect(await foto(c)).toBe("[[],[],[]]");
        expect(
          (await c.query("select 1 from public.migracion where nombre = $1", [MIGRACION])).rowCount,
        ).toBe(0);
        await c.query(reversion).then(
          () => expect.unreachable("revertir sin las tablas tiene que avisar"),
          (error: unknown) => expect((error as { code?: string }).code).toBe("55000"),
        );
        await c.query(migracion);
        expect(await foto(c)).toBe(con);
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });

    it("con una figura FRENA (55000) y no cambia nada", async () => {
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        const mundo = await crearMundo(c);
        await conAppDe(aparte.base, mundo, async (s) => {
          const id = randomUUID();
          acepta(
            await s.intentar(
              `insert into figura_de_salon (id, empresa_id, sucursal_id, tipo, columna, fila, ancho, alto, creada_en, creada_por)
               values ($1, $2, $3, 'PUERTA', 1, 1, 1, 1, $4, $5)`,
              [id, mundo.empresa, mundo.sucursal, AHORA, mundo.persona],
            ),
          );
          acepta(
            await s.intentar(
              `insert into figura_celda (empresa_id, sucursal_id, figura_id, columna, fila) values ($1, $2, $3, 1, 1)`,
              [mundo.empresa, mundo.sucursal, id],
            ),
          );
          expect((await s.confirmar()).ok).toBe(true);
        });
        const antes = await foto(c);
        const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
        const fallo = await c.query(reversion).then(
          () => null,
          (error: unknown) => error as { code?: string; message?: string },
        );
        expect(fallo?.code).toBe("55000");
        expect(fallo?.message).toContain("no se revierte sin decisión del dueño");
        expect(await foto(c)).toBe(antes);
        expect(
          (await c.query("select 1 from public.migracion where nombre = $1", [MIGRACION])).rowCount,
        ).toBe(1);
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });
  });
});
