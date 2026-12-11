import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { empresaId, personaId } from "../../src/primitivas/identificadores/marca";
import { grupoDeBase, opcionDeBase, productoDeBase } from "./catalogo-apoyo";
import { comoEmpresa, crearBaseAparte } from "./entorno";
import { acepta, check, conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import { SesionDePrueba, esperarBloqueo } from "./sesiones";
import { articuloDeBase, depositoDeBase } from "./stock-apoyo";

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

  describe("los dos motivos de negocio más probables: una mesa abierta y una orden en curso", () => {
    it("CUENTA_ABIERTA: una cuenta abierta con una línea vigente ata; con la línea anulada, ya no", async () => {
      const p = await productoDeBase(dueno, m.empresa, { clase: "REVENTA" });
      const cuenta = randomUUID();
      await dueno.query(
        "insert into cuenta_consumo (id, empresa_id, sucursal_id, abierta_por, abierta_en) values ($1, $2, $3, $4, now())",
        [cuenta, m.empresa, m.sucursal, m.persona],
      );
      // La posición, el total y la línea entran juntos: la base exige que cuadren al confirmar.
      await dueno.query("begin");
      try {
        await dueno.query(
          "update cuenta_consumo set ultima_posicion = 1, total_provisorio = 10 where id = $1",
          [cuenta],
        );
        await dueno.query(
          `insert into linea_cuenta (id, empresa_id, cuenta_id, posicion, producto_id, descripcion, origen_del_precio, precio_base, precio_unitario, cantidad,
                                     unidad_de_venta, paso_de_cantidad, alicuota, creada_por, creada_en)
           values ($1, $2, $3, 1, $4, 'Prueba', 'ABIERTO', 10, 10, 1, 'UNIDAD', 1, '21', $5, now())`,
          [randomUUID(), m.empresa, cuenta, p, m.persona],
        );
        expect(await atada(p)).toBe("CUENTA_ABIERTA");
        await dueno.query("commit");
      } catch (error) {
        await dueno.query("rollback");
        throw error;
      }
      check(await cambiar(p, "VENDIBLE"), "producto_clase_con_dependencias");
      // La línea se anula (queda el registro, no se borra) y el total de la cuenta vuelve a cuadrar: ya no hay nada vigente del producto. La anula la persona del contexto.
      const sesion = await SesionDePrueba.abrir(
        propia.base,
        "pedernal_app",
        comoEmpresa(empresaId(m.empresa), personaId(m.persona)),
      );
      try {
        acepta(
          await sesion.intentar(
            "update linea_cuenta set estado = 'ANULADA', anulada_por = $2, anulada_en = now(), motivo_de_anulacion = 'Prueba' where cuenta_id = $1",
            [cuenta, m.persona],
          ),
        );
        acepta(
          await sesion.intentar("update cuenta_consumo set total_provisorio = 0 where id = $1", [
            cuenta,
          ]),
        );
        acepta(await sesion.confirmar());
      } finally {
        await sesion.cerrar();
      }
      // Lo anulado o cerrado conserva sus datos congelados (alícuota, descripción, precio): no ata.
      expect(await atada(p)).toBeNull();
      acepta(await cambiar(p, "VENDIBLE"));
    });

    it("PRODUCCION: una orden abierta ata aunque el artículo ya no esté activo y la receta esté retirada", async () => {
      // La orden exige un artículo del producto y su receta con componentes (esos dos motivos se ven primero); retirados los dos, queda solo la orden.
      const deposito1 = await depositoDeBase(dueno, m, { deVenta: true });
      const deposito2 = await depositoDeBase(dueno, m);
      const { articulo: harina } = await articuloDeBase(dueno, m);
      const producto = await productoDeBase(dueno, m.empresa, { clase: "VENDIBLE" });
      const articulo = randomUUID();
      await dueno.query(
        "insert into articulo_de_stock (id, empresa_id, producto_id, unidad_de_stock_id, dimension) values ($1, $2, $3, 'UNIDAD', 'CONTEO')",
        [articulo, m.empresa, producto],
      );
      const receta = randomUUID();
      await dueno.query("begin");
      try {
        await dueno.query(
          "insert into composicion (id, empresa_id, producto_id, numero, rinde, creada_por, creada_en) values ($1, $2, $3, 1, 10, $4, now())",
          [receta, m.empresa, producto, m.persona],
        );
        await dueno.query(
          "insert into componente_de_composicion (empresa_id, composicion_id, numero, articulo_id, cantidad, unidad_id, dimension) values ($1, $2, 1, $3, 6, 'UNIDAD', 'CONTEO')",
          [m.empresa, receta, harina],
        );
        await dueno.query("commit");
      } catch (error) {
        await dueno.query("rollback");
        throw error;
      }
      await dueno.query(
        `insert into orden_de_produccion (id, empresa_id, producto_id, articulo_id, composicion_id, deposito_id, deposito_destino_id, cantidad_esperada, abierta_por, abierta_en)
         values ($1, $2, $3, $4, $5, $6, $7, 100, $8, now())`,
        [randomUUID(), m.empresa, producto, articulo, receta, deposito1, deposito2, m.persona],
      );
      expect(await atada(producto)).toBe("STOCK");
      await dueno.query("update articulo_de_stock set activo = false where id = $1", [articulo]);
      expect(await atada(producto)).toBe("RECETA");
      // Una versión vacía retira la receta.
      await dueno.query(
        "insert into composicion (id, empresa_id, producto_id, numero, rinde, creada_por, creada_en) values ($1, $2, $3, 2, 10, $4, now())",
        [randomUUID(), m.empresa, producto, m.persona],
      );
      expect(await atada(producto)).toBe("PRODUCCION");
    });
  });

  describe("quién puede ejecutar la regla y qué tablas lee", () => {
    const TABLAS = [
      "producto",
      "articulo_de_stock",
      "renglon_de_movimiento",
      "conteo_registro",
      "composicion",
      "componente_de_composicion",
      "consumo_de_opcion",
      "version_de_opcion",
      "oferta_de_proveedor",
      "presentacion_de_producto",
      "linea_de_orden",
      "linea_de_recepcion",
      "linea_de_comprobante",
      "orden_de_produccion",
      "cuenta_consumo",
      "linea_cuenta",
    ];

    it("las 16 tablas que mira la regla son las de la migración y la aplicación puede leer cada una", async () => {
      const sql = await readFile(
        join(import.meta.dirname, "../../migraciones/0170_cambio_de_clase_vendible_reventa.sql"),
        "utf8",
      );
      const declaradas = [
        ...(/ARRAY\[([^\]]+)\] LOOP/.exec(sql)?.[1] ?? "").matchAll(/'([a-z_]+)'/g),
      ].map((x) => x[1]);
      expect([...declaradas].sort()).toEqual([...TABLAS].sort());
      expect(TABLAS).toHaveLength(16);
      for (const tabla of TABLAS) {
        const { rows } = await dueno.query<{ puede: boolean }>(
          "select has_table_privilege('pedernal_app', $1, 'SELECT') as puede",
          [`public.${tabla}`],
        );
        expect(rows[0]?.puede, `pedernal_app sin SELECT sobre ${tabla}`).toBe(true);
      }
    });

    it("solo la aplicación ejecuta producto_clase_atada: el rol público no", async () => {
      const { rows } = await dueno.query<{ rol: string; puede: boolean }>(
        `select r as rol, has_function_privilege(r, 'public.producto_clase_atada(uuid, uuid)', 'EXECUTE') as puede
           from unnest(array['pedernal_app', 'pedernal_publico', 'pedernal_grupo', 'pedernal_trabajos', 'pedernal_plataforma']) as r`,
      );
      expect(Object.fromEntries(rows.map((r) => [r.rol, r.puede]))).toEqual({
        pedernal_app: true,
        pedernal_publico: false,
        pedernal_grupo: false,
        pedernal_trabajos: false,
        pedernal_plataforma: false,
      });
      const publico = await SesionDePrueba.abrirConToken(propia.base, "pedernal_publico", null);
      try {
        const r = await publico.intentar("select producto_clase_atada($1, $2)", [
          m.empresa,
          randomUUID(),
        ]);
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.codigo).toBe("42501");
      } finally {
        await publico.cerrar();
      }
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
        const pedido = b.directo("update producto set clase_de_uso = 'VENDIBLE' where id = $1", [
          p,
        ]);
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

    it.each([
      [
        "activar un artículo que existía inactivo y sin movimientos (controlarArticulo lee el producto con FOR SHARE)",
        "STOCK",
      ],
      [
        "guardar la primera receta con componentes de un producto sin receta vigente (guardarComposicion lee el producto con FOR SHARE)",
        "RECETA",
      ],
    ] as const)("filas que ya existen: %s", async (_caso, motivo) => {
      const esStock = motivo === "STOCK";
      const p = esStock
        ? (await articuloDeBase(dueno, m, { clase: "REVENTA", activo: false })).producto
        : await productoDeBase(dueno, m.empresa, { clase: "VENDIBLE" });
      const harina = (await articuloDeBase(dueno, m)).articulo;
      expect(await atada(p)).toBeNull();
      const a = await abrirApp();
      const b = await abrirApp();
      try {
        // A hace lo que hace el caso de uso: toma el producto compartido y escribe sobre filas que ya existen.
        acepta(await a.intentar("select id from producto where id = $1 for share", [p]));
        if (esStock) {
          acepta(
            await a.intentar("update articulo_de_stock set activo = true where producto_id = $1", [
              p,
            ]),
          );
        } else {
          acepta(
            await a.intentar(
              "insert into composicion (id, empresa_id, producto_id, numero, rinde, creada_por, creada_en) values ($1, $2, $3, 1, 1, $4, now())",
              [randomUUID(), m.empresa, p, m.persona],
            ),
          );
        }
        const pedido = b.directo("update producto set clase_de_uso = $2 where id = $1", [
          p,
          esStock ? "VENDIBLE" : "REVENTA",
        ]);
        expect(await esperarBloqueo(dueno, b.pid)).toBe(true);
        if (!esStock) {
          // El primer componente entra en la misma transacción que su versión (T3): sin él, una versión vacía no ata.
          const { rows } = await a
            .directo("select id from composicion where producto_id = $1", [p])
            .then((r) => ({ rows: r.ok ? r.rows : [] }));
          acepta(
            await a.intentar(
              `insert into componente_de_composicion (empresa_id, composicion_id, numero, articulo_id, cantidad, unidad_id, dimension) values ($1, $2, 1, $3, 1, 'UNIDAD', 'CONTEO')`,
              [m.empresa, rows[0]?.["id"], harina],
            ),
          );
        }
        expect((await a.confirmar()).ok).toBe(true);
        const r = await pedido;
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.restriccion).toBe("producto_clase_con_dependencias");
      } finally {
        await a.cerrar();
        await b.cerrar();
      }
      expect(await atada(p)).toBe(motivo);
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
        const segundo = y.directo("update producto set clase_de_uso = 'REVENTA' where id = $1", [
          p,
        ]);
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
