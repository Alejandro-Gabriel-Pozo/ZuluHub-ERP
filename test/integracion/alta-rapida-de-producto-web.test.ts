import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  darDeAltaRapidaElProducto,
  darDeAltaRapidaLasFilas,
  type DependenciasDeAltaRapidaWeb,
} from "../../src/composicion/alta-rapida-de-producto-web";
import { err } from "../../src/primitivas/resultado/resultado";
import { nombreAlAzarDeProducto } from "./catalogo-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { nuevoId } from "./stock-casos-apoyo";

/**
 * El alta rápida de un producto de la cocina (`alta-rapida-de-producto-web.ts`, DEC-PRO-011) contra una base real y los roles reales: da de alta y, si la clase lleva stock, lo deja controlado;
 * repetir (o hacerlo a la vez) no duplica el producto, el artículo ni la auditoría; sin permiso de crear no se escribe nada; sin permiso de controlar el producto se crea igual y lo dice; una empresa
 * no toca a la otra; una clase que no es de la cocina sale como el genérico; si se corta entre crear y controlar, repetir el mismo pedido lo termina.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });
const RONDAS = 3;
const GENERICO = "CATALOGO_ACCION_NO_PERMITIDA";

describe.skipIf(base === null)("alta rápida de un producto de la cocina", () => {
  let c: MontajeDeCompras;
  let e: EscenarioDeCompras;
  let d: DependenciasDeAltaRapidaWeb;

  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    e = await c.escenario();
    d = {
      casosDeUsoDeCatalogo: () => c.catalogoCasos,
      casosDeUsoDeStock: () => c.stockCasos,
      respuesta: { registrar: () => undefined },
    };
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const pedido = (cambio: Record<string, unknown> = {}) => ({
    claveDeCreacion: nuevoId(),
    claseDeUso: "MATERIA_PRIMA",
    unidadBaseId: "KILOGRAMO",
    nombre: nombreAlAzarDeProducto(),
    ...cambio,
  });
  const productos = (empresa = e.empresa) =>
    c.contar("select count(*) as n from producto where empresa_id = $1", [empresa]);
  const articulos = (productoId: string) =>
    c.contar("select count(*) as n from articulo_de_stock where producto_id = $1 and activo", [
      productoId,
    ]);
  const auditorias = async (empresa = e.empresa) => (await c.auditoria(empresa)).length;
  const fila = async (productoId: string) =>
    (
      await c.filas<{ clase_de_uso: string; falta_completar: boolean; nombre: string }>(
        "select clase_de_uso, falta_completar, nombre from producto where id = $1",
        [productoId],
      )
    )[0];
  const rechazo = (r: Awaited<ReturnType<typeof darDeAltaRapidaElProducto>>) =>
    r.ok ? null : r.error.codigo;

  it("una materia prima se da de alta («Falta completar») y queda controlando stock, con una auditoría por cada escritura", async () => {
    const antes = await auditorias();
    const p = pedido({ nombre: "Harina 000" });
    const r = await darDeAltaRapidaElProducto(d, e.gerente, p);
    expect(r).toEqual({
      ok: true,
      dato: {
        productoId: p.claveDeCreacion,
        yaExistia: false,
        controlado: true,
        sinControlar: false,
      },
    });
    expect(await fila(p.claveDeCreacion)).toEqual({
      clase_de_uso: "MATERIA_PRIMA",
      falta_completar: true,
      nombre: "Harina 000",
    });
    expect(await articulos(p.claveDeCreacion)).toBe(1);
    // Producto y artículo, más el depósito «De venta» de cada sucursal que no tenía ninguno.
    expect(await auditorias()).toBe(antes + 4);
  });

  it("una reventa también queda controlando stock; un elaborado se da de alta sin artículo (aparece solo como ingrediente)", async () => {
    const reventa = pedido({ claseDeUso: "REVENTA", unidadBaseId: "UNIDAD" });
    expect(await darDeAltaRapidaElProducto(d, e.gerente, reventa)).toMatchObject({
      ok: true,
      dato: { controlado: true },
    });
    expect(await articulos(reventa.claveDeCreacion)).toBe(1);
    const elaborado = pedido({ claseDeUso: "ELABORADO", unidadBaseId: "LITRO" });
    expect(await darDeAltaRapidaElProducto(d, e.gerente, elaborado)).toEqual({
      ok: true,
      dato: {
        productoId: elaborado.claveDeCreacion,
        yaExistia: false,
        controlado: false,
        sinControlar: false,
      },
    });
    expect(await articulos(elaborado.claveDeCreacion)).toBe(0);
    expect((await fila(elaborado.claveDeCreacion))?.clase_de_uso).toBe("ELABORADO");
  });

  it("IDEMPOTENCIA: repetir el mismo pedido devuelve el producto ya creado y no escribe ni audita otra vez", async () => {
    const p = pedido();
    await darDeAltaRapidaElProducto(d, e.gerente, p);
    const productosAntes = await productos();
    const auditoriasAntes = await auditorias();
    for (let i = 0; i < RONDAS; i++) {
      expect(await darDeAltaRapidaElProducto(d, e.gerente, p)).toEqual({
        ok: true,
        dato: {
          productoId: p.claveDeCreacion,
          yaExistia: true,
          controlado: true,
          sinControlar: false,
        },
      });
    }
    expect(await productos()).toBe(productosAntes);
    expect(await articulos(p.claveDeCreacion)).toBe(1);
    expect(await auditorias()).toBe(auditoriasAntes);
  });

  it("la misma clave con otro contenido no pisa nada: sale el rechazo y el producto queda como estaba", async () => {
    const p = pedido({ nombre: "Sal fina" });
    await darDeAltaRapidaElProducto(d, e.gerente, p);
    const r = await darDeAltaRapidaElProducto(d, e.gerente, { ...p, nombre: "Sal gruesa" });
    expect(r.ok).toBe(false);
    expect((await fila(p.claveDeCreacion))?.nombre).toBe("Sal fina");
  });

  it("CONCURRENCIA: el mismo pedido a la vez deja un solo producto y un solo artículo", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const p = pedido();
      const rs = await Promise.all([
        darDeAltaRapidaElProducto(d, e.gerente, p),
        darDeAltaRapidaElProducto(d, e.gerente, p),
        darDeAltaRapidaElProducto(d, e.administrador, p),
      ]);
      expect(rs.filter((r) => r.ok && r.dato.controlado).length).toBeGreaterThanOrEqual(1);
      expect(
        await c.contar("select count(*) as n from producto where id = $1", [p.claveDeCreacion]),
      ).toBe(1);
      expect(await articulos(p.claveDeCreacion)).toBe(1);
    }
  });

  it("CONCURRENCIA: dos altas distintas con el mismo nombre dan un solo producto y el rechazo del repetido", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const nombre = nombreAlAzarDeProducto();
      const rs = await Promise.all([
        darDeAltaRapidaElProducto(d, e.gerente, pedido({ nombre })),
        darDeAltaRapidaElProducto(d, e.gerente, pedido({ nombre })),
      ]);
      expect(rs.filter((r) => r.ok)).toHaveLength(1);
      expect(
        await c.contar("select count(*) as n from producto where empresa_id = $1 and nombre = $2", [
          e.empresa,
          nombre,
        ]),
      ).toBe(1);
    }
  });

  it("sin permiso de crear (operador) no se escribe nada y sale el motivo del guard", async () => {
    const p = pedido();
    const antes = await productos();
    expect(rechazo(await darDeAltaRapidaElProducto(d, e.operador, p))).toBe("SIN_PERMISO");
    expect(await productos()).toBe(antes);
    expect(await fila(p.claveDeCreacion)).toBeUndefined();
  });

  it("una clase que no es de la cocina, un pedido mal formado o un nombre vacío no escriben nada", async () => {
    const antes = await productos();
    for (const claseDeUso of ["VENDIBLE", "INSUMO", "OTRA"]) {
      expect(rechazo(await darDeAltaRapidaElProducto(d, e.gerente, pedido({ claseDeUso })))).toBe(
        GENERICO,
      );
    }
    expect(rechazo(await darDeAltaRapidaElProducto(d, e.gerente, { nombre: "x" }))).toBe(GENERICO);
    expect(rechazo(await darDeAltaRapidaElProducto(d, e.gerente, pedido({ nombre: "  " })))).toBe(
      "CATALOGO_FALTA_EL_NOMBRE",
    );
    expect(await productos()).toBe(antes);
  });

  it("AISLAMIENTO: lo que se da de alta en una empresa no existe en la otra, y el mismo nombre se puede usar en las dos", async () => {
    const otra = await c.escenario();
    const nombre = nombreAlAzarDeProducto();
    const p = pedido({ nombre });
    await darDeAltaRapidaElProducto(d, e.gerente, p);
    expect(
      await c.contar("select count(*) as n from producto where empresa_id = $1 and nombre = $2", [
        otra.empresa,
        nombre,
      ]),
    ).toBe(0);
    expect(await darDeAltaRapidaElProducto(d, otra.gerente, pedido({ nombre }))).toMatchObject({
      ok: true,
      dato: { yaExistia: false, controlado: true, sinControlar: false },
    });
  });

  it("sin permiso de controlar el producto SE CREA igual y la respuesta dice que no quedó controlado", async () => {
    const sinControl: DependenciasDeAltaRapidaWeb = {
      ...d,
      casosDeUsoDeStock: () => ({ controlarArticulo: () => Promise.resolve(err("SIN_PERMISO")) }),
    };
    const p = pedido();
    expect(await darDeAltaRapidaElProducto(sinControl, e.gerente, p)).toEqual({
      ok: true,
      dato: {
        productoId: p.claveDeCreacion,
        yaExistia: false,
        controlado: false,
        sinControlar: true,
      },
    });
    expect((await fila(p.claveDeCreacion))?.clase_de_uso).toBe("MATERIA_PRIMA");
    expect(await articulos(p.claveDeCreacion)).toBe(0);
  });

  it("si se corta entre crear y controlar, el producto queda creado y repetir el mismo pedido termina el control sin duplicar", async () => {
    const cortado: DependenciasDeAltaRapidaWeb = {
      ...d,
      casosDeUsoDeStock: () => ({
        controlarArticulo: () => Promise.reject(new Error("se cortó")),
      }),
    };
    const p = pedido();
    const r = await darDeAltaRapidaElProducto(cortado, e.gerente, p);
    expect(r.ok).toBe(false);
    expect(await articulos(p.claveDeCreacion)).toBe(0);
    expect(await fila(p.claveDeCreacion)).toBeDefined();
    expect(await darDeAltaRapidaElProducto(d, e.gerente, p)).toEqual({
      ok: true,
      dato: {
        productoId: p.claveDeCreacion,
        yaExistia: true,
        controlado: true,
        sinControlar: false,
      },
    });
    expect(await articulos(p.claveDeCreacion)).toBe(1);
    expect(
      await c.contar("select count(*) as n from producto where id = $1", [p.claveDeCreacion]),
    ).toBe(1);
  });

  describe("la carga rápida por filas (DEC-PRO-013)", () => {
    const filas = (n: number, cambio: Record<string, unknown> = {}) =>
      Array.from({ length: n }, () => pedido(cambio));
    const nombres = (lista: readonly { claveDeCreacion: string }[]) =>
      lista.map((f) => f.claveDeCreacion);
    const productosDe = async (claves: readonly string[]) =>
      c.contar("select count(*) as n from producto where id = any($1::uuid[])", [claves]);
    const articulosDe = async (claves: readonly string[]) =>
      c.contar(
        "select count(*) as n from articulo_de_stock where producto_id = any($1::uuid[]) and activo",
        [claves],
      );

    it("da de alta cada fila y la deja controlada si lleva stock; devuelve el resultado de cada una en el mismo orden", async () => {
      const lista = [
        pedido({ claseDeUso: "MATERIA_PRIMA" }),
        pedido({ claseDeUso: "ELABORADO", unidadBaseId: "LITRO" }),
        pedido({ claseDeUso: "REVENTA", unidadBaseId: "UNIDAD" }),
      ];
      const r = await darDeAltaRapidaLasFilas(d, e.gerente, lista);
      expect(r).toEqual({
        ok: true,
        dato: [
          {
            ok: true,
            dato: {
              productoId: lista[0]?.claveDeCreacion,
              yaExistia: false,
              controlado: true,
              sinControlar: false,
            },
          },
          {
            ok: true,
            dato: {
              productoId: lista[1]?.claveDeCreacion,
              yaExistia: false,
              controlado: false,
              sinControlar: false,
            },
          },
          {
            ok: true,
            dato: {
              productoId: lista[2]?.claveDeCreacion,
              yaExistia: false,
              controlado: true,
              sinControlar: false,
            },
          },
        ],
      });
      expect(await productosDe(nombres(lista))).toBe(3);
      expect(await articulosDe(nombres(lista))).toBe(2);
    });

    it("una fila con error queda con su error y las demás se guardan igual (nombre repetido, clase inválida, nombre vacío)", async () => {
      const repetido = pedido({ nombre: "Azúcar" });
      await darDeAltaRapidaElProducto(d, e.gerente, repetido);
      const lista = [
        pedido(),
        pedido({ nombre: "Azúcar" }),
        pedido({ claseDeUso: "VENDIBLE" }),
        pedido({ nombre: " " }),
        pedido(),
      ];
      const r = await darDeAltaRapidaLasFilas(d, e.gerente, lista);
      expect(r.ok).toBe(true);
      const dato = r.ok ? r.dato : [];
      expect(dato.map((x) => x.ok)).toEqual([true, false, false, false, true]);
      const codigoDe = (i: number) => {
        const f = dato[i];
        return f === undefined || f.ok ? null : f.error.codigo;
      };
      expect(codigoDe(2)).toBe(GENERICO);
      expect(codigoDe(3)).toBe("CATALOGO_FALTA_EL_NOMBRE");
      expect(await productosDe(nombres([lista[0]!, lista[4]!]))).toBe(2);
      expect(await productosDe(nombres([lista[1]!, lista[2]!, lista[3]!]))).toBe(0);
    });

    it("IDEMPOTENCIA: guardar otra vez el mismo pedido no duplica nada ni audita de más; las filas ya creadas vuelven como «yaExistia»", async () => {
      const lista = filas(4);
      await darDeAltaRapidaLasFilas(d, e.gerente, lista);
      const auditoriasAntes = await auditorias();
      for (let i = 0; i < RONDAS; i++) {
        const r = await darDeAltaRapidaLasFilas(d, e.gerente, lista);
        expect(r.ok && r.dato.every((x) => x.ok && x.dato.yaExistia && x.dato.controlado)).toBe(
          true,
        );
      }
      expect(await productosDe(nombres(lista))).toBe(4);
      expect(await articulosDe(nombres(lista))).toBe(4);
      expect(await auditorias()).toBe(auditoriasAntes);
    });

    it("reintentar un pedido donde unas filas fallaron guarda solo las que faltan (las buenas no se duplican)", async () => {
      const buenas = filas(2);
      const mala = pedido({ claseDeUso: "OTRA" });
      const primera = await darDeAltaRapidaLasFilas(d, e.gerente, [...buenas, mala]);
      expect(primera.ok && primera.dato.map((x) => x.ok)).toEqual([true, true, false]);
      const arreglada = { ...mala, claseDeUso: "MATERIA_PRIMA" };
      const segunda = await darDeAltaRapidaLasFilas(d, e.gerente, [...buenas, arreglada]);
      expect(segunda.ok && segunda.dato.map((x) => x.ok && x.dato.yaExistia)).toEqual([
        true,
        true,
        false,
      ]);
      expect(await productosDe(nombres([...buenas, arreglada]))).toBe(3);
    });

    it("CONCURRENCIA: el mismo pedido guardado a la vez desde dos pestañas deja un solo producto y un solo artículo por fila", async () => {
      for (let ronda = 0; ronda < RONDAS; ronda++) {
        const lista = filas(3);
        const rs = await Promise.all([
          darDeAltaRapidaLasFilas(d, e.gerente, lista),
          darDeAltaRapidaLasFilas(d, e.administrador, lista),
        ]);
        expect(rs.every((r) => r.ok)).toBe(true);
        expect(await productosDe(nombres(lista))).toBe(3);
        expect(await articulosDe(nombres(lista))).toBe(3);
      }
    });

    it("CONCURRENCIA: dos cargas distintas con el mismo nombre dejan un solo producto de ese nombre", async () => {
      for (let ronda = 0; ronda < RONDAS; ronda++) {
        const nombre = nombreAlAzarDeProducto();
        const rs = await Promise.all([
          darDeAltaRapidaLasFilas(d, e.gerente, [pedido({ nombre })]),
          darDeAltaRapidaLasFilas(d, e.gerente, [pedido({ nombre })]),
        ]);
        const resultados = rs.flatMap((r) => (r.ok ? r.dato : []));
        expect(resultados.filter((x) => x.ok)).toHaveLength(1);
        expect(
          await c.contar(
            "select count(*) as n from producto where empresa_id = $1 and nombre = $2",
            [e.empresa, nombre],
          ),
        ).toBe(1);
      }
    });

    it("el mismo nombre dos veces en un mismo pedido: la primera se guarda y la segunda sale con el rechazo", async () => {
      const nombre = nombreAlAzarDeProducto();
      const lista = [pedido({ nombre }), pedido({ nombre })];
      const r = await darDeAltaRapidaLasFilas(d, e.gerente, lista);
      expect(r.ok && r.dato.map((x) => x.ok)).toEqual([true, false]);
      expect(await productosDe(nombres(lista))).toBe(1);
    });

    it("sin permiso de crear (operador) ninguna fila escribe y cada una sale con el motivo del guard", async () => {
      const lista = filas(2);
      const r = await darDeAltaRapidaLasFilas(d, e.operador, lista);
      expect(r.ok && r.dato.map((x) => (x.ok ? null : x.error.codigo))).toEqual([
        "SIN_PERMISO",
        "SIN_PERMISO",
      ]);
      expect(await productosDe(nombres(lista))).toBe(0);
    });

    it("sin permiso de controlar las filas se crean igual y dicen que no quedaron controladas", async () => {
      const sinControl: DependenciasDeAltaRapidaWeb = {
        ...d,
        casosDeUsoDeStock: () => ({ controlarArticulo: () => Promise.resolve(err("SIN_PERMISO")) }),
      };
      const lista = filas(2);
      const r = await darDeAltaRapidaLasFilas(sinControl, e.gerente, lista);
      expect(r.ok && r.dato.every((x) => x.ok && !x.dato.controlado && x.dato.sinControlar)).toBe(
        true,
      );
      expect(await productosDe(nombres(lista))).toBe(2);
      expect(await articulosDe(nombres(lista))).toBe(0);
    });

    it("AISLAMIENTO: lo cargado en una empresa no aparece en la otra, que puede usar los mismos nombres", async () => {
      const otra = await c.escenario();
      const lista = filas(2);
      await darDeAltaRapidaLasFilas(d, e.gerente, lista);
      const iguales = lista.map((f) => ({ ...f, claveDeCreacion: nuevoId() }));
      expect(await productos(otra.empresa)).toBe(0);
      const r = await darDeAltaRapidaLasFilas(d, otra.gerente, iguales);
      expect(r.ok && r.dato.every((x) => x.ok)).toBe(true);
      expect(await productos(otra.empresa)).toBe(2);
    });

    it("un pedido que no es una lista, vacío o con más filas que el tope sale como el genérico sin escribir nada", async () => {
      const antes = await productos();
      for (const crudo of [undefined, "x", {}, [], filas(101)]) {
        const r = await darDeAltaRapidaLasFilas(d, e.gerente, crudo);
        expect(r.ok ? null : r.error.codigo).toBe(GENERICO);
      }
      expect(await productos()).toBe(antes);
    });
  });
});
