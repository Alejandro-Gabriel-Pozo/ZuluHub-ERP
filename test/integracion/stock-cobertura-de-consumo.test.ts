import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearConsultasDeStock } from "../../src/modulos/stock/publico";
import { armarElDado, type ElDado } from "../escenarios/dado";
import { productoDeBase } from "./catalogo-apoyo";
import { nuevoId, valorDe } from "./ventas-apoyo";

/**
 * Los avisos de «sin artículo ni receta» (DEC-STK-026) contra una base real: al VENDER, cada insumo de una opción que no tenía de dónde descontar deja UNA constancia en la misma transacción del cierre
 * (repetir o cerrar a la vez no la duplica, la venta pasa y no descuenta nada de ese insumo) y la consulta del aviso la ve solo gerente y administrador (`stock.ver_cobertura_de_consumo`) y solo en su empresa y sus sucursales; al CARGAR, la consulta
 * dice cuáles de los insumos que se acaban de guardar no tienen hoy artículo ni receta (con artículo o con receta no avisa) y no escribe nada.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

describe.skipIf(base === null)("stock: cobertura de lo que consume una opción", () => {
  let d: ElDado;
  let consultas: ReturnType<typeof crearConsultasDeStock>;
  beforeAll(async () => {
    if (base === null) return;
    d = await armarElDado(base);
    consultas = crearConsultasDeStock({
      transacciones: d.m.entorno as unknown as Parameters<
        typeof crearConsultasDeStock
      >[0]["transacciones"],
      reglas: d.m.reglas,
    });
  });
  afterAll(async () => {
    if (base !== null) await d.cerrar();
  });

  /** Una empresa con una milanesa (receta: nalga) y una opción «Salsa casera» que consume un elaborado SIN artículo ni receta. */
  const mundo = async () => {
    const empresa = await d.empresa();
    const carne = await d.insumo(empresa, {
      existencia: "10000",
      unidad: "GRAMO",
      nombre: "Nalga",
    });
    const salsa = await productoDeBase(d.m.dueno, empresa.e.empresa, { clase: "ELABORADO" });
    await d.ponerNombre(salsa, "Salsa de tomate casera");
    const milanesa = await d.plato(empresa, {
      nombre: "Milanesa de nalga",
      precio: "2000",
      receta: [[carne, "200"]],
    });
    const conSalsa = await d.opcionQueConsume(empresa, milanesa, {
      nombre: "Salsa casera",
      consumos: [[salsa, "1"]],
    });
    return { empresa, carne, salsa, milanesa, conSalsa };
  };
  const vender = (w: Awaited<ReturnType<typeof mundo>>, ejemplarId = nuevoId()) =>
    d.venderYCerrar(
      w.empresa,
      [{ producto: w.milanesa, cantidad: "2", extra: { opcionIds: [w.conSalsa] } }],
      ejemplarId,
    );
  const constancias = (empresa: string) =>
    d.m.filas(
      `select entidad_id, despues from auditoria_empresa where empresa_id = $1 and accion = 'CONSUMO_SIN_COBERTURA'`,
      [empresa],
    );

  it("al vender un insumo sin artículo ni receta, la venta pasa, solo baja la receta del plato y queda UNA constancia con el insumo y la sucursal", async () => {
    const w = await mundo();
    const venta = await vender(w);
    valorDe(await venta.cerrar());
    expect(await d.salidasDeLaVenta(venta.ejemplarId)).toEqual([
      { articulo: w.carne.articulo, cantidad: "-400.0000" },
    ]);
    const filas = await constancias(w.empresa.e.empresa);
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({
      entidad_id: venta.ejemplarId,
      despues: { insumoId: w.salsa, sucursalId: w.empresa.e.sucursal },
    });
    const aviso = valorDe(
      await consultas.coberturaDeUnaVenta(w.empresa.e.gerente, { ejemplarId: venta.ejemplarId }),
    );
    expect(aviso.map((i) => i.insumoId)).toEqual([w.salsa]);
    // `ponerNombre` le suma un sufijo único al nombre: se comprueba que es el del insumo.
    expect(aviso[0]?.nombre?.startsWith("Salsa de tomate casera")).toBe(true);
  });

  it("IDEMPOTENCIA: repetir el cierre no suma otra constancia ni otro descuento", async () => {
    const w = await mundo();
    const venta = await vender(w);
    valorDe(await venta.cerrar());
    const otra = valorDe(await venta.cerrar());
    expect(otra.yaEstabaCerrada).toBe(true);
    expect(await constancias(w.empresa.e.empresa)).toHaveLength(1);
    expect(await d.salidasDeLaVenta(venta.ejemplarId)).toHaveLength(1);
  });

  it("CONCURRENCIA: dos cierres a la vez de la misma cuenta dejan una sola venta y una sola constancia", async () => {
    const w = await mundo();
    const venta = await vender(w);
    const resultados = await Promise.all([venta.cerrar(), venta.cerrar()]);
    expect(resultados.every((r) => r.ok)).toBe(true);
    expect(await constancias(w.empresa.e.empresa)).toHaveLength(1);
    expect(await d.salidasDeLaVenta(venta.ejemplarId)).toHaveLength(1);
  });

  it("dos ventas distintas con el mismo insumo dejan una constancia cada una, cada una en su ejemplar", async () => {
    const w = await mundo();
    const a = await vender(w);
    const b = await vender(w);
    valorDe(await a.cerrar());
    valorDe(await b.cerrar());
    const filas = await constancias(w.empresa.e.empresa);
    expect(filas.map((f) => f["entidad_id"]).sort()).toEqual([a.ejemplarId, b.ejemplarId].sort());
  });

  it("una venta cuya opción SÍ tiene artículo no deja constancia ni aviso", async () => {
    const empresa = await d.empresa();
    const carne = await d.insumo(empresa, {
      existencia: "10000",
      unidad: "GRAMO",
      nombre: "Nalga",
    });
    const salsa = await d.insumo(empresa, { existencia: "100", unidad: "UNIDAD", nombre: "Salsa" });
    const milanesa = await d.plato(empresa, {
      nombre: "Milanesa",
      precio: "2000",
      receta: [[carne, "200"]],
    });
    const conSalsa = await d.opcionQueConsume(empresa, milanesa, {
      nombre: "Con salsa",
      consumos: [[salsa.producto, "1"]],
    });
    const venta = await d.venderYCerrar(empresa, [
      { producto: milanesa, cantidad: "1", extra: { opcionIds: [conSalsa] } },
    ]);
    valorDe(await venta.cerrar());
    expect(await constancias(empresa.e.empresa)).toEqual([]);
    expect(
      valorDe(
        await consultas.coberturaDeUnaVenta(empresa.e.gerente, { ejemplarId: venta.ejemplarId }),
      ),
    ).toEqual([]);
  });

  it("AISLAMIENTO: otra empresa no ve nunca la constancia de esta venta, ni con el mismo ejemplar", async () => {
    const w = await mundo();
    const otra = await mundo();
    const venta = await vender(w);
    valorDe(await venta.cerrar());
    expect(
      valorDe(
        await consultas.coberturaDeUnaVenta(otra.empresa.e.gerente, {
          ejemplarId: venta.ejemplarId,
        }),
      ),
    ).toEqual([]);
    expect(
      valorDe(
        await consultas.coberturaDeUnaVenta(w.empresa.e.gerente, { ejemplarId: venta.ejemplarId }),
      ),
    ).toHaveLength(1);
  });

  it("PERMISO: sin persona el servidor rechaza; un ejemplar mal formado no revienta ni devuelve nada", async () => {
    const w = await mundo();
    const venta = await vender(w);
    valorDe(await venta.cerrar());
    const sinPersona = await consultas.coberturaDeUnaVenta(
      { ...w.empresa.e.gerente, personaId: null },
      { ejemplarId: venta.ejemplarId },
    );
    expect(sinPersona.ok).toBe(false);
    expect(
      valorDe(
        await consultas.coberturaDeUnaVenta(w.empresa.e.gerente, { ejemplarId: "no-es-un-id" }),
      ),
    ).toEqual([]);
  });

  it("PERMISO POR ROL (respuesta del dueño del 17/12/2026): gerente y administrador ven los avisos; el operador no, ni al vender ni al cargar", async () => {
    const w = await mundo();
    const venta = await vender(w);
    valorDe(await venta.cerrar());
    const { gerente, administrador, operador } = w.empresa.e;
    for (const quien of [gerente, administrador]) {
      expect(
        valorDe(await consultas.coberturaDeUnaVenta(quien, { ejemplarId: venta.ejemplarId })),
      ).toHaveLength(1);
      expect(
        valorDe(await consultas.coberturaDeInsumos(quien, { productoIds: [w.salsa] })),
      ).toEqual([w.salsa]);
    }
    const alVender = await consultas.coberturaDeUnaVenta(operador, {
      ejemplarId: venta.ejemplarId,
    });
    const alCargar = await consultas.coberturaDeInsumos(operador, { productoIds: [w.salsa] });
    expect(alVender.ok).toBe(false);
    expect(alCargar.ok).toBe(false);
  });

  it("la consulta SOLO LEE: pedirla muchas veces no cambia el libro ni la auditoría", async () => {
    const w = await mundo();
    const venta = await vender(w);
    valorDe(await venta.cerrar());
    const contar = () =>
      d.m.filas(`select count(*)::int as n from auditoria_empresa where empresa_id = $1`, [
        w.empresa.e.empresa,
      ]);
    const antes = await contar();
    for (let i = 0; i < 3; i += 1) {
      await consultas.coberturaDeUnaVenta(w.empresa.e.gerente, { ejemplarId: venta.ejemplarId });
    }
    expect(await contar()).toEqual(antes);
  });

  describe("al cargar", () => {
    it("de los insumos pedidos avisa solo los que no tienen artículo activo ni receta vigente; con artículo o con receta no avisa", async () => {
      const w = await mundo();
      const conArticulo = await d.insumo(w.empresa, { existencia: "5", nombre: "Con artículo" });
      // Un producto con receta vigente (con ingredientes): descuenta por su receta, así que no avisa.
      const conReceta = await d.plato(w.empresa, {
        nombre: "Elaborado con receta",
        precio: null,
        receta: [[w.carne, "50"]],
      });
      const sinNada = await productoDeBase(d.m.dueno, w.empresa.e.empresa, { clase: "ELABORADO" });
      const avisan = valorDe(
        await consultas.coberturaDeInsumos(w.empresa.e.gerente, {
          productoIds: [w.salsa, conArticulo.producto, conReceta, sinNada, w.salsa],
        }),
      );
      expect([...avisan].sort()).toEqual([w.salsa, sinNada].sort());
    });

    it("un id que no existe, de otra empresa o mal formado no figura, y sin ids no consulta nada", async () => {
      const w = await mundo();
      const ajena = await mundo();
      const avisan = valorDe(
        await consultas.coberturaDeInsumos(w.empresa.e.gerente, {
          productoIds: [ajena.salsa, nuevoId(), "no-es-un-id"],
        }),
      );
      expect(avisan).toEqual([]);
      expect(
        valorDe(await consultas.coberturaDeInsumos(w.empresa.e.gerente, { productoIds: [] })),
      ).toEqual([]);
    });

    it("sin persona el servidor rechaza", async () => {
      const w = await mundo();
      const r = await consultas.coberturaDeInsumos(
        { ...w.empresa.e.gerente, personaId: null },
        { productoIds: [w.salsa] },
      );
      expect(r.ok).toBe(false);
    });
  });
});
