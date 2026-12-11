import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { empresaId, personaId } from "../../src/primitivas/identificadores/marca";
import { grupoDeBase, opcionDeBase, productoDeBase } from "./catalogo-apoyo";
import { comoEmpresa, crearBaseAparte } from "./entorno";
import { acepta, check, conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import { SesionDePrueba, esperarBloqueo } from "./sesiones";
import { articuloDeBase } from "./stock-apoyo";

/**
 * 0170: la clase de un producto pasa entre VENDIBLE y REVENTA y solo eso, y solo si nada está atado (decisión del dueño, 11/12/2026). Con el rol de la aplicación y una base propia
 * (la concurrencia necesita transacciones confirmadas de verdad). Cubre: el cambio y su repetición, que las otras clases siguen inmutables, cada motivo que ata (con el motivo que
 * devuelve `producto_clase_atada`), lo que NO ata, el aislamiento entre empresas y la carrera entre un cambio y quien inserta algo atado (en los dos órdenes).
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("0170: cambio de clase VENDIBLE <-> REVENTA (base real)", () => {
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

  const cambiar = (producto: string, clase: string) =>
    conAppDe(propia.base, m, (s) =>
      s.intentar("update producto set clase_de_uso = $2 where id = $1", [producto, clase]),
    );
  const atada = async (producto: string, empresa = m.empresa): Promise<string | null> =>
    (
      await dueno.query<{ r: string | null }>("select producto_clase_atada($1, $2) as r", [
        empresa,
        producto,
      ])
    ).rows[0]?.r ?? null;
  const claseDe = async (producto: string): Promise<string> =>
    (
      await dueno.query<{ clase_de_uso: string }>(
        "select clase_de_uso from producto where id = $1",
        [producto],
      )
    ).rows[0]?.clase_de_uso ?? "";

  describe("el cambio permitido", () => {
    it("pasa de VENDIBLE a REVENTA y de vuelta, y el paso a la misma clase no cambia nada", async () => {
      const p = await productoDeBase(dueno, m.empresa, { clase: "VENDIBLE" });
      await conAppDe(propia.base, m, async (s) => {
        const a = await s.intentar(
          "update producto set clase_de_uso = 'REVENTA' where id = $1 returning clase_de_uso, version",
          [p],
        );
        acepta(a);
        expect(a.ok && a.rows[0]).toMatchObject({ clase_de_uso: "REVENTA", version: 2 });
        const igual = await s.intentar(
          "update producto set clase_de_uso = 'REVENTA' where id = $1 returning version",
          [p],
        );
        acepta(igual);
        const b = await s.intentar(
          "update producto set clase_de_uso = 'VENDIBLE' where id = $1 returning clase_de_uso",
          [p],
        );
        acepta(b);
        expect(b.ok && b.rows[0]).toMatchObject({ clase_de_uso: "VENDIBLE" });
      });
      // Todo se deshizo al cerrar la sesión: el producto sigue como estaba.
      expect(await claseDe(p)).toBe("VENDIBLE");
    });

    it("un artículo de stock inactivo y sin movimientos no ata", async () => {
      const { producto } = await articuloDeBase(dueno, m, { clase: "REVENTA", activo: false });
      expect(await atada(producto)).toBeNull();
      acepta(await cambiar(producto, "VENDIBLE"));
    });
  });

  describe("lo que no cambia", () => {
    it.each([
      ["INSUMO", "REVENTA"],
      ["MATERIA_PRIMA", "VENDIBLE"],
      ["REVENTA", "ELABORADO"],
      ["VENDIBLE", "INSUMO"],
      ["ELABORADO", "VENDIBLE"],
    ] as const)("%s -> %s sigue siendo inmutable", async (de, a) => {
      const p = await productoDeBase(dueno, m.empresa, { clase: de });
      check(await cambiar(p, a), "producto_clase_de_uso_inmutable");
    });
  });

  describe("cada motivo que ata el producto", () => {
    it("STOCK: un artículo de stock activo", async () => {
      const { producto } = await articuloDeBase(dueno, m, { clase: "REVENTA" });
      expect(await atada(producto)).toBe("STOCK");
      check(await cambiar(producto, "VENDIBLE"), "producto_clase_con_dependencias");
      expect(await claseDe(producto)).toBe("REVENTA");
    });

    it("COMPRAS: una presentación de compra", async () => {
      const p = await productoDeBase(dueno, m.empresa, { clase: "REVENTA" });
      await dueno.query(
        `insert into presentacion_de_producto (empresa_id, producto_id, nombre, nombre_clave, cantidad) values ($1, $2, 'Caja', 'caja', 6)`,
        [m.empresa, p],
      );
      expect(await atada(p)).toBe("COMPRAS");
      check(await cambiar(p, "VENDIBLE"), "producto_clase_con_dependencias");
    });

    it("CONSUMO_DE_OPCION: lo consume la versión vigente de una opción", async () => {
      const vendible = await productoDeBase(dueno, m.empresa, { clase: "VENDIBLE" });
      const grupo = await grupoDeBase(dueno, m.empresa, vendible, { clase: "ADICIONAL" });
      const insumo = await productoDeBase(dueno, m.empresa, { clase: "REVENTA" });
      // La versión y su consumo entran en la MISMA transacción (K7 de 0025).
      await dueno.query("begin");
      try {
        const { version } = await opcionDeBase(dueno, m.empresa, vendible, grupo);
        await dueno.query(
          "insert into consumo_de_opcion (empresa_id, version_de_opcion_id, numero, insumo_id, cantidad) values ($1, $2, 1, $3, 1)",
          [m.empresa, version, insumo],
        );
        await dueno.query("commit");
      } catch (error) {
        await dueno.query("rollback");
        throw error;
      }
      expect(await atada(insumo)).toBe("CONSUMO_DE_OPCION");
      check(await cambiar(insumo, "VENDIBLE"), "producto_clase_con_dependencias");
    });

    it("RECETA: la vigente con componentes ata; una versión vacía (receta retirada) no", async () => {
      const vendible = await productoDeBase(dueno, m.empresa, { clase: "VENDIBLE" });
      const { articulo } = await articuloDeBase(dueno, m, { clase: "MATERIA_PRIMA" });
      const receta = async (numero: number, conComponente: boolean) => {
        const id = randomUUID();
        await dueno.query("begin");
        try {
          await dueno.query(
            "insert into composicion (id, empresa_id, producto_id, numero, rinde, creada_por, creada_en) values ($1, $2, $3, $4, 1, $5, now())",
            [id, m.empresa, vendible, numero, m.persona],
          );
          if (conComponente) {
            await dueno.query(
              `insert into componente_de_composicion (empresa_id, composicion_id, numero, articulo_id, cantidad, unidad_id, dimension)
               values ($1, $2, 1, $3, 1, 'UNIDAD', 'CONTEO')`,
              [m.empresa, id, articulo],
            );
          }
          await dueno.query("commit");
        } catch (error) {
          await dueno.query("rollback");
          throw error;
        }
      };
      await receta(1, true);
      expect(await atada(vendible)).toBe("RECETA");
      check(await cambiar(vendible, "REVENTA"), "producto_clase_con_dependencias");
      await receta(2, false);
      expect(await atada(vendible)).toBeNull();
      acepta(await cambiar(vendible, "REVENTA"));
    });
  });

  describe("aislamiento entre empresas", () => {
    it("la regla mira solo la empresa pedida y otra empresa no puede cambiar el producto", async () => {
      const { producto } = await articuloDeBase(dueno, m, { clase: "REVENTA" });
      expect(await atada(producto, m.empresa)).toBe("STOCK");
      expect(await atada(producto, otra.empresa)).toBeNull();
      const desdeOtra = await conAppDe(propia.base, otra, (s) =>
        s.intentar("update producto set clase_de_uso = 'VENDIBLE' where id = $1", [producto]),
      );
      acepta(desdeOtra);
      expect(desdeOtra.ok && desdeOtra.filas).toBe(0);
      expect(await claseDe(producto)).toBe("REVENTA");
    });
  });

  describe("concurrencia: un cambio de clase contra quien inserta algo atado", () => {
    const abrirApp = () =>
      SesionDePrueba.abrir(
        propia.base,
        "pedernal_app",
        comoEmpresa(empresaId(m.empresa), personaId(m.persona)),
      );
    const insertarAtado = (c: pg.Client, producto: string) =>
      c.query(
        `insert into presentacion_de_producto (empresa_id, producto_id, nombre, nombre_clave, cantidad) values ($1, $2, 'Caja', 'caja', 6)`,
        [m.empresa, producto],
      );

    it("A inserta lo atado y no confirma; B pide el cambio y espera; A confirma: B falla", async () => {
      const p = await productoDeBase(dueno, m.empresa, { clase: "REVENTA" });
      const a = new pg.Client({ connectionString: propia.base.dueno });
      await a.connect();
      const b = await abrirApp();
      try {
        await a.query("begin");
        await insertarAtado(a, p);
        const pedido = b.directo("update producto set clase_de_uso = 'VENDIBLE' where id = $1", [p]);
        expect(await esperarBloqueo(dueno, b.pid)).toBe(true);
        await a.query("commit");
        const r = await pedido;
        expect(r.ok).toBe(false);
        if (!r.ok) {
          expect(r.codigo).toBe("23514");
          expect(r.restriccion).toBe("producto_clase_con_dependencias");
        }
      } finally {
        await a.query("rollback").catch(() => undefined);
        await a.end();
        await b.cerrar();
      }
      expect(await claseDe(p)).toBe("REVENTA");
      expect(await atada(p)).toBe("COMPRAS");
    });

    it("B pide el cambio primero y todavía no confirma; A intenta insertar lo atado y espera; B confirma: A entra con la clase nueva", async () => {
      const p = await productoDeBase(dueno, m.empresa, { clase: "REVENTA" });
      const a = new pg.Client({ connectionString: propia.base.dueno });
      await a.connect();
      const b = await abrirApp();
      try {
        const cambio = await b.directo(
          "update producto set clase_de_uso = 'VENDIBLE' where id = $1",
          [p],
        );
        expect(cambio.ok).toBe(true);
        const { rows } = await a.query<{ pid: number }>("select pg_backend_pid() as pid");
        await a.query("begin");
        const insercion = insertarAtado(a, p);
        expect(await esperarBloqueo(dueno, rows[0]?.pid ?? 0)).toBe(true);
        expect((await b.confirmar()).ok).toBe(true);
        await insercion;
        await a.query("commit");
      } finally {
        await a.query("rollback").catch(() => undefined);
        await a.end();
        await b.cerrar();
      }
      // El cambio se hizo primero: el producto quedó VENDIBLE y la fila atada entró después, sin que nadie la pase por alto.
      expect(await claseDe(p)).toBe("VENDIBLE");
      expect(await atada(p)).toBe("COMPRAS");
    });

    it("dos cambios a la vez al mismo producto: los dos terminan sin error y la clase queda en un valor válido (se fija el estado)", async () => {
      const p = await productoDeBase(dueno, m.empresa, { clase: "VENDIBLE" });
      const [x, y] = await Promise.all([abrirApp(), abrirApp()]);
      try {
        const primero = await x.directo(
          "update producto set clase_de_uso = 'REVENTA' where id = $1",
          [p],
        );
        expect(primero.ok).toBe(true);
        const segundo = y.directo("update producto set clase_de_uso = 'REVENTA' where id = $1", [p]);
        expect(await esperarBloqueo(dueno, y.pid)).toBe(true);
        expect((await x.confirmar()).ok).toBe(true);
        expect((await segundo).ok).toBe(true);
        expect((await y.confirmar()).ok).toBe(true);
      } finally {
        await x.cerrar();
        await y.cerrar();
      }
      expect(await claseDe(p)).toBe("REVENTA");
    });
  });
});
