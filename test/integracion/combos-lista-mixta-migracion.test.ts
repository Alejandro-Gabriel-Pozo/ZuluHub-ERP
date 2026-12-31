import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  MAXIMO_DE_PLATOS_POR_LISTA,
  MINIMO_DE_PLATOS_EN_LISTA_MIXTA,
} from "../../src/modulos/catalogo/dominio/conjuntos";
import { grupoDeBase, opcionDeBase, precioDeBase, productoDeBase } from "./catalogo-apoyo";
import { crearBaseAparte } from "./entorno";
import { acepta, check, clave, conAppDe, crearMundo, referencia, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import type { Intento, SesionDePrueba } from "./sesiones";
import { revertirElRenombre } from "./renombre-de-vidriera-apoyo";

/**
 * Migración 0190 (lugares con platos de varias secciones): SQL directo con el rol de la aplicación sobre una base propia; cada caso corre en una transacción que se
 * deshace (`conAppDe`) y fuerza los disparadores diferidos con `SET CONSTRAINTS ALL IMMEDIATE`. Previene: un lugar de lista con sección, con un solo plato o con
 * «toda la sección», un plato repetido, de otra empresa, que es otro combo o que no se vende, una versión con platos de menos o completada después, una unidad
 * vendida que la lista no nombra, y una reversión que borra datos o deja los cuerpos de 0189 cambiados.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const AHORA = "2026-12-15T12:00:00Z";
const PRECIO_DEL_COMBO = "1000";
const PRECIO_ID = randomUUID();

type Opcion = Readonly<{ opcion: string; version: string; grupo: string }>;

/** Lo que arma el dueño de la base: dos secciones, platos de cada una, un café con medidas, un insumo, otro combo y un plato de otra empresa. */
async function prepararCarta(c: pg.Client, m: Mundo, otra: Mundo) {
  const seccion = async (nombre: string, orden: number) => {
    const id = randomUUID();
    await c.query(
      "insert into seccion_de_vidriera (id, empresa_id, nombre, nombre_clave, orden) values ($1, $2, $3, $4, $5)",
      [id, m.empresa, nombre, nombre.toLowerCase(), orden],
    );
    return id;
  };
  const bebidas = await seccion("Bebidas", 0);
  const sinAlcohol = await seccion("Sin alcohol", 1);
  const enSeccion = async (nombre: string, seccionId: string | null) => {
    const id = await productoDeBase(c, m.empresa, { nombre });
    await c.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [id, seccionId]);
    return id;
  };
  const gaseosa = await enSeccion("Gaseosa", bebidas);
  const agua = await enSeccion("Agua saborizada", sinAlcohol);
  const soda = await enSeccion("Soda", null);
  const cafe = await enSeccion("Cafe", bebidas);
  const insumo = await productoDeBase(c, m.empresa, { nombre: "Azucar", clase: "INSUMO" });
  const otroCombo = await productoDeBase(c, m.empresa, { nombre: "Otro combo", clase: "CONJUNTO" });
  const ajeno = await productoDeBase(c, otra.empresa, { nombre: "Plato ajeno" });
  const combo = await productoDeBase(c, m.empresa, { nombre: "Combo", clase: "CONJUNTO" });
  await precioDeBase(c, {
    empresa: m.empresa,
    producto: combo,
    precio: PRECIO_DEL_COMBO,
    desde: AHORA,
  });
  const grupo = await grupoDeBase(c, m.empresa, cafe, {
    clase: "VARIANTE",
    esTamano: true,
    esObligatorio: true,
  });
  const medida = async (nombre: string, orden: number): Promise<Opcion> => ({
    ...(await opcionDeBase(c, m.empresa, cafe, grupo, { nombre, orden })),
    grupo,
  });
  const chico = await medida("Chico", 0);
  const mediano = await medida("Mediano", 1);
  return {
    bebidas,
    sinAlcohol,
    gaseosa,
    agua,
    soda,
    cafe,
    insumo,
    otroCombo,
    ajeno,
    combo,
    chico,
    mediano,
  };
}

type Carta = Awaited<ReturnType<typeof prepararCarta>>;

/** El contenido y la línea, con el rol de la aplicación dentro de una sesión de prueba. */
function sql(m: Mundo, d: Carta) {
  const version = async (s: SesionDePrueba): Promise<Intento & { id: string }> => {
    const id = randomUUID();
    const r = await s.intentar(
      `insert into version_de_conjunto (id, empresa_id, producto_id, numero, componentes, creada_por, creada_en)
       values ($1, $2, $3, (select coalesce(max(v.numero), 0) + 1 from version_de_conjunto v where v.producto_id = $3), 1, $4, $5)`,
      [id, m.empresa, d.combo, m.persona, AHORA],
    );
    return { ...r, id };
  };
  const lugar = (
    s: SesionDePrueba,
    v: string,
    tipo: string,
    candidatos: number,
    seccion: string | null,
  ) =>
    s.intentar(
      `insert into componente_de_conjunto (empresa_id, version_id, posicion, tipo, cantidad, seccion_de_vidriera_id, candidatos)
       values ($1, $2, 1, $3, 1, $4, $5)`,
      [m.empresa, v, tipo, seccion, candidatos],
    );
  const candidato = (
    s: SesionDePrueba,
    v: string,
    producto: string,
    orden: number,
    x: Partial<{ variante: string | null; medidas: number; empresa: string }> = {},
  ) =>
    s.intentar(
      `insert into candidato_de_componente (empresa_id, version_id, posicion, producto_id, orden, variante_opcion_id, opciones_predefinidas, medidas)
       values ($1, $2, 1, $3, $4, $5, 0, $6)`,
      [x.empresa ?? m.empresa, v, producto, orden, x.variante ?? null, x.medidas ?? 0],
    );
  const medida = (s: SesionDePrueba, v: string, producto: string, o: string, orden: number) =>
    s.intentar(
      `insert into medida_de_candidato (empresa_id, version_id, posicion, producto_id, variante_opcion_id, orden)
       values ($1, $2, 1, $3, $4, $5)`,
      [m.empresa, v, producto, o, orden],
    );
  /** Un lugar de lista con la gaseosa (Bebidas) y el agua saborizada (Sin alcohol). */
  const gaseosaOAgua = async (s: SesionDePrueba): Promise<string> => {
    const v = await version(s);
    acepta(v);
    acepta(await lugar(s, v.id, "ELECCION_EN_LISTA", 2, null));
    acepta(await candidato(s, v.id, d.gaseosa, 1));
    acepta(await candidato(s, v.id, d.agua, 2));
    return v.id;
  };
  return { version, lugar, candidato, medida, gaseosaOAgua };
}

describe.skipIf(base === null)(
  "migración 0190: lugares con platos de varias secciones (SQL directo)",
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let dueno: pg.Client;
    let m: Mundo;
    let otra: Mundo;
    let d: Carta;
    let q: ReturnType<typeof sql>;

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
      m = await crearMundo(dueno);
      otra = await crearMundo(dueno);
      d = await prepararCarta(dueno, m, otra);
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
        "select pg_get_constraintdef(oid) as d from pg_constraint where conname = 'componente_forma_ck' and conrelid = 'componente_de_conjunto'::regclass",
      );
      expect(rows[0]?.d).toContain(
        `candidatos >= ${MINIMO_DE_PLATOS_EN_LISTA_MIXTA}) AND (candidatos <= ${MAXIMO_DE_PLATOS_POR_LISTA}`,
      );
    });

    it("L1: una lista con platos de dos secciones (y uno sin sección) confirma; un lugar de una sección y un fijo siguen como antes", async () => {
      await conAppDe(b(), m, async (s) => {
        await q.gaseosaOAgua(s);
        acepta(await diferidos(s));
      });
      await conAppDe(b(), m, async (s) => {
        const v = await q.version(s);
        acepta(v);
        acepta(await q.lugar(s, v.id, "ELECCION_EN_LISTA", 3, null));
        acepta(await q.candidato(s, v.id, d.gaseosa, 1));
        acepta(await q.candidato(s, v.id, d.agua, 2));
        acepta(await q.candidato(s, v.id, d.soda, 3));
        acepta(await diferidos(s));
      });
      // Lo de antes de 0190: toda la sección (0 platos) y una lista de la propia sección.
      await conAppDe(b(), m, async (s) => {
        const v = await q.version(s);
        acepta(v);
        acepta(await q.lugar(s, v.id, "ELECCION_EN_SECCION", 0, d.bebidas));
        acepta(await diferidos(s));
      });
      await conAppDe(b(), m, async (s) => {
        const v = await q.version(s);
        acepta(v);
        acepta(await q.lugar(s, v.id, "ELECCION_EN_SECCION", 1, d.bebidas));
        acepta(await q.candidato(s, v.id, d.gaseosa, 1));
        acepta(await diferidos(s));
      });
    });

    it("L1: la lista no lleva sección ni producto, no es «toda la sección» y tiene entre 2 y 50 platos", async () => {
      await conAppDe(b(), m, async (s) => {
        const v = await q.version(s);
        acepta(v);
        check(await q.lugar(s, v.id, "ELECCION_EN_LISTA", 2, d.bebidas), "componente_forma_ck");
        check(await q.lugar(s, v.id, "ELECCION_EN_LISTA", 0, null), "componente_forma_ck");
        check(await q.lugar(s, v.id, "ELECCION_EN_LISTA", 1, null), "componente_forma_ck");
        check(await q.lugar(s, v.id, "ELECCION_EN_LISTA", 51, null), "componente_candidatos_ck");
        // Un tipo que no existe rompe `componente_tipo_ck` y también `componente_forma_ck` (la forma enumera los tipos): Postgres informa el primero por orden de nombre, así que se pide
        // que sea un rechazo de CHECK de cualquiera de las dos.
        const otroTipo = await q.lugar(s, v.id, "OTRO_TIPO", 2, null);
        expect(otroTipo.ok).toBe(false);
        expect(otroTipo.ok ? null : otroTipo.codigo).toBe("23514");
        expect(otroTipo.ok ? null : otroTipo.restriccion).toMatch(/^componente_(tipo|forma)_ck$/);
        // Un lugar de una sección sigue exigiendo su sección.
        check(await q.lugar(s, v.id, "ELECCION_EN_SECCION", 2, null), "componente_forma_ck");
        const conProducto = await s.intentar(
          `insert into componente_de_conjunto (empresa_id, version_id, posicion, tipo, cantidad, producto_id, candidatos)
           values ($1, $2, 1, 'ELECCION_EN_LISTA', 1, $3, 2)`,
          [m.empresa, v.id, d.gaseosa],
        );
        check(conProducto, "componente_forma_ck");
      });
    });

    it("C2: la versión trae EXACTAMENTE los platos que declara la lista y no se completa después", async () => {
      await conAppDe(b(), m, async (s) => {
        const v = await q.version(s);
        acepta(v);
        acepta(await q.lugar(s, v.id, "ELECCION_EN_LISTA", 3, null));
        acepta(await q.candidato(s, v.id, d.gaseosa, 1));
        acepta(await q.candidato(s, v.id, d.agua, 2));
        check(await diferidos(s), "conjunto_version_incompleta");
      });
      await conAppDe(b(), m, async (s) => {
        const v = await q.gaseosaOAgua(s);
        acepta(await diferidos(s));
        // `SET CONSTRAINTS ALL IMMEDIATE` deja el cuadre inmediato el resto de la transacción: se vuelve a diferir para ver que lo rechaza AL CIERRE.
        acepta(await s.intentar("set constraints all deferred"));
        acepta(await q.candidato(s, v, d.soda, 3));
        check(await diferidos(s), "conjunto_version_incompleta");
      });
    });

    it("L2: un plato no se repite en la lista, ni con otra medida", async () => {
      await conAppDe(b(), m, async (s) => {
        const v = await q.version(s);
        acepta(v);
        acepta(await q.lugar(s, v.id, "ELECCION_EN_LISTA", 2, null));
        acepta(await q.candidato(s, v.id, d.cafe, 1, { medidas: 2 }));
        clave(
          await q.candidato(s, v.id, d.cafe, 2, { variante: d.chico.opcion }),
          "candidato_de_componente_pkey",
        );
        clave(
          await q.candidato(s, v.id, d.cafe, 3, { medidas: 2 }),
          "candidato_de_componente_pkey",
        );
      });
    });

    it("L3: el plato de la lista se vende, no es otro combo y es de esta empresa; en un lugar de una sección sigue siendo de ESA sección", async () => {
      await conAppDe(b(), m, async (s) => {
        const v = await q.version(s);
        acepta(v);
        acepta(await q.lugar(s, v.id, "ELECCION_EN_LISTA", 3, null));
        check(await q.candidato(s, v.id, d.otroCombo, 1), "conjunto_dentro_de_conjunto");
        check(await q.candidato(s, v.id, d.insumo, 1), "candidato_incoherente");
        // De otra empresa: la clave foránea compuesta la ata a la empresa del lugar.
        referencia(await q.candidato(s, v.id, d.ajeno, 1), "candidato_producto_fkey");
        // Un plato con medidas entra con la medida fijada o con las medidas a elegir, como en un lugar de una sección.
        check(await q.candidato(s, v.id, d.cafe, 1), "candidato_medida_no_fijada");
        acepta(await q.candidato(s, v.id, d.cafe, 1, { variante: d.chico.opcion }));
      });
      await conAppDe(b(), m, async (s) => {
        const v = await q.version(s);
        acepta(v);
        acepta(await q.lugar(s, v.id, "ELECCION_EN_SECCION", 1, d.bebidas));
        // El agua es de «Sin alcohol»: en un lugar de la sección Bebidas no entra.
        check(await q.candidato(s, v.id, d.agua, 1), "candidato_incoherente");
        acepta(await q.candidato(s, v.id, d.gaseosa, 1));
      });
    });

    it("0189 vale igual: un plato de la lista mixta con dos medidas para elegir confirma", async () => {
      await conAppDe(b(), m, async (s) => {
        const v = await q.version(s);
        acepta(v);
        acepta(await q.lugar(s, v.id, "ELECCION_EN_LISTA", 2, null));
        acepta(await q.candidato(s, v.id, d.agua, 1));
        acepta(await q.candidato(s, v.id, d.cafe, 2, { medidas: 2 }));
        acepta(await q.medida(s, v.id, d.cafe, d.chico.opcion, 1));
        acepta(await q.medida(s, v.id, d.cafe, d.mediano.opcion, 2));
        acepta(await diferidos(s));
      });
    });

    /** Una línea de cuenta con el combo (una versión con la lista mixta del agua y el café con dos medidas) y la inserción de la unidad que se sella. */
    const lineaConLista = async (s: SesionDePrueba) => {
      const version = await q.version(s);
      acepta(version);
      acepta(await q.lugar(s, version.id, "ELECCION_EN_LISTA", 2, null));
      acepta(await q.candidato(s, version.id, d.agua, 1));
      acepta(await q.candidato(s, version.id, d.cafe, 2, { medidas: 2 }));
      acepta(await q.medida(s, version.id, d.cafe, d.chico.opcion, 1));
      acepta(await q.medida(s, version.id, d.cafe, d.mediano.opcion, 2));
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
          [m.empresa, linea, d.combo, version.id],
        ),
      );
      return (producto: string, o: Opcion | null) =>
        s.intentar(
          `insert into linea_cuenta_componente (empresa_id, linea_id, version_id, posicion, unidad, producto_id, descripcion, variante_opcion_id,
                                                variante_version_de_opcion_id, variante_nombre, precio_id, precio_de_lista, alicuota, opciones)
           values ($1, $2, $3, 1, 1, $4, 'Plato', $5, $6, $7, $8, '500', '21', 0)`,
          [
            m.empresa,
            linea,
            version.id,
            producto,
            o?.opcion ?? null,
            o?.version ?? null,
            o === null ? null : "Medida",
            PRECIO_ID,
          ],
        );
    };

    it("L4: la unidad vendida es un plato de la lista, de la sección que sea; uno que la lista no nombra no se sella", async () => {
      await conAppDe(b(), m, async (s) => {
        const unidad = await lineaConLista(s);
        // La gaseosa es de la carta pero esta lista no la nombra; el café sin una de sus medidas tampoco.
        check(await unidad(d.gaseosa, null), "linea_de_conjunto_incoherente");
        check(await unidad(d.cafe, null), "linea_de_conjunto_incoherente");
        acepta(await unidad(d.agua, null));
        acepta(await diferidos(s));
      });
    });

    it("L4 + 0189: un plato de la lista mixta con medidas a elegir se sella con UNA de ellas", async () => {
      await conAppDe(b(), m, async (s) => {
        const unidad = await lineaConLista(s);
        // Una medida que no es del café no se sella; la que ofrece la lista, sí.
        check(await unidad(d.agua, d.chico), "linea_de_conjunto_incoherente");
        acepta(await unidad(d.cafe, d.mediano));
        acepta(await diferidos(s));
      });
    });

    it("solo inserción y aislamiento: nadie cambia ni borra un plato de la lista mixta y otra empresa no lo ve", async () => {
      let version = "";
      await conAppDe(b(), m, async (s) => {
        version = await q.gaseosaOAgua(s);
        acepta(await diferidos(s));
        acepta(await s.confirmar());
      });
      await expect(
        dueno.query("update componente_de_conjunto set cantidad = cantidad"),
      ).rejects.toThrow();
      await expect(dueno.query("delete from candidato_de_componente")).rejects.toThrow();
      await conAppDe(b(), m, async (s) => {
        expect((await s.intentar("update candidato_de_componente set orden = orden")).ok).toBe(
          false,
        );
        expect((await s.intentar("delete from candidato_de_componente")).ok).toBe(false);
      });
      await conAppDe(b(), otra, async (o) => {
        const r = await o.intentar(
          "select count(*)::int as n from candidato_de_componente where version_id = $1",
          [version],
        );
        expect(r.ok ? r.rows[0]?.["n"] : null).toBe(0);
      });
    });

    describe("reversión", () => {
      const REVERSION = "reversiones/0190_revertir_lugares_con_platos_de_varias_secciones.sql";
      const MIGRACION = "0190_lugares_con_platos_de_varias_secciones.sql";
      const leer = (archivo: string) => readFile(join(CARPETA_DE_MIGRACIONES, archivo), "utf8");
      const foto = async (c: pg.Client): Promise<string> => {
        const restricciones = await c.query(
          `select conname, pg_get_constraintdef(oid) as def from pg_constraint
            where conrelid = 'componente_de_conjunto'::regclass and conname in ('componente_tipo_ck', 'componente_forma_ck') order by 1`,
        );
        const cuerpos = await c.query(
          `select proname, md5(prosrc) as h from pg_proc where pronamespace = 'public'::regnamespace
            and proname in ('conjunto_candidato_validar_alta', 'conjunto_version_cuadra', 'linea_componente_validar_alta') order by 1`,
        );
        return JSON.stringify([restricciones.rows, cuerpos.rows]);
      };

      it("sin datos deja la base como con 0189 (cuerpos de 0189 incluidos) y se vuelve a aplicar igual; repetirla avisa", async () => {
        const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
        const c = new pg.Client({ connectionString: aparte.base.dueno });
        await c.connect();
        await revertirElRenombre(c);
        try {
          const con = await foto(c);
          await c.query(await leer(REVERSION));
          const sin = JSON.parse(await foto(c)) as unknown[][];
          expect(JSON.stringify(sin[0])).not.toContain("ELECCION_EN_LISTA");
          expect(
            (await c.query("select 1 from public.migracion where nombre = $1", [MIGRACION]))
              .rowCount,
          ).toBe(0);
          // Los cuerpos que quedan son los de 0189, tal cual.
          const de0189 = await leer("0189_medidas_de_un_plato_del_combo.sql");
          for (const funcion of [
            "conjunto_candidato_validar_alta",
            "linea_componente_validar_alta",
          ]) {
            const { rows } = await c.query<{ src: string }>(
              "select prosrc as src from pg_proc where proname = $1",
              [funcion],
            );
            expect(de0189, funcion).toContain((rows[0]?.src ?? "no está").trim());
          }
          await c.query(await leer(REVERSION)).then(
            () => expect.unreachable("revertir sin el tipo tiene que avisar"),
            (error: unknown) => expect((error as { code?: string }).code).toBe("55000"),
          );
          await c.query(await leer(MIGRACION));
          expect(await foto(c)).toBe(con);
        } finally {
          await c.end();
          await aparte.destruir();
        }
      });

      it("con un lugar de lista mixta FRENA (55000) y no cambia nada", async () => {
        const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
        const c = new pg.Client({ connectionString: aparte.base.dueno });
        await c.connect();
        try {
          const mundo = await crearMundo(c);
          const ajena = await crearMundo(c);
          const datos = await prepararCarta(c, mundo, ajena);
          await conAppDe(aparte.base, mundo, async (s) => {
            await sql(mundo, datos).gaseosaOAgua(s);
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
