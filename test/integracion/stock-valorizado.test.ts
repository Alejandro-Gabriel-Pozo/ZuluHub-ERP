import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { BaseDePruebas } from "./global";
import {
  montarStock,
  nuevoId,
  valorDe,
  type EscenarioDeStock,
  type MontajeDeStock,
} from "./stock-casos-apoyo";

/**
 * La pestaña «Valorizado» (`existenciasValorizadas`, DEC-STK-009) contra una base real: el permiso `costos.ver` lo decide el servidor, el alcance de sucursales y el aislamiento entre empresas, lo que no tiene
 * costo sale aparte y nunca como cero, el total es la suma de los valores de las filas (todas las páginas), una página tras otra cubre todo sin repetir ni saltear, y repetir o leer a la vez da lo mismo.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const b = (): BaseDePruebas => {
  if (base === null) throw new Error("sin base de pruebas");
  return base;
};

/** Centavos de un texto «123.45» sin pasar por `Number` (ADR-006). */
const centavos = (importe: string): bigint => {
  const [enteros = "0", fraccion = ""] = importe.split(".");
  return BigInt(enteros) * 100n + BigInt(fraccion.padEnd(2, "0").slice(0, 2));
};

describe.skipIf(base === null)("stock: valorizado", () => {
  let c: MontajeDeStock;
  let e: EscenarioDeStock;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarStock(b());
    e = await c.escenario();
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const renglon = (producto: string, cantidad: string, costoUnitario?: string) => ({
    productoId: producto,
    cantidad,
    unidadId: "UNIDAD",
    ...(costoUnitario === undefined ? {} : { costoUnitario }),
  });
  const entrada = (dep: string, renglones: ReturnType<typeof renglon>[], quien = e.gerente) =>
    c.casos.registrarEntrada(quien, {
      clave: nuevoId(),
      depositoId: dep,
      motivo: "COMPRA",
      renglones,
    });
  const valorizado = async (
    m: EscenarioDeStock,
    entradaDeConsulta: { depositoId?: string; despuesDe?: unknown } = {},
    quien = m.gerente,
  ) =>
    valorDe(
      await c.consultas.existenciasValorizadas(
        quien,
        entradaDeConsulta as Parameters<typeof c.consultas.existenciasValorizadas>[1],
      ),
    );

  it("solo el gerente y el administrador lo ven: el operador es rechazado en el servidor y no recibe nada", async () => {
    const m = await c.escenario();
    const dep = await c.deposito(m);
    const a = await c.articulo(m);
    valorDe(await entrada(dep, [renglon(a.producto, "10", "4")], m.gerente));
    expect(await c.consultas.existenciasValorizadas(m.operador, { depositoId: dep })).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    for (const quien of [m.gerente, m.administrador]) {
      const r = await valorizado(m, { depositoId: dep }, quien);
      expect(r.valorTotal).toBe("40.00");
      expect(r.filas).toHaveLength(1);
    }
  });

  it("el detalle trae existencia, costo y valor; lo que no tiene costo sale con valor en null y sus unidades aparte, y no entra al total", async () => {
    const m = await c.escenario();
    const dep = await c.deposito(m);
    const conCosto = await c.articulo(m);
    const mitad = await c.articulo(m);
    const sinCosto = await c.articulo(m);
    valorDe(await entrada(dep, [renglon(conCosto.producto, "3", "2.5")], m.gerente));
    // 10 sin costo y después 10 a 2: el valor es el de las 10 valorizadas; las otras 10 quedan «sin costo».
    valorDe(await entrada(dep, [renglon(mitad.producto, "10")], m.gerente));
    valorDe(await entrada(dep, [renglon(mitad.producto, "10", "2")], m.gerente));
    valorDe(await entrada(dep, [renglon(sinCosto.producto, "4")], m.gerente));
    const r = await valorizado(m, { depositoId: dep });
    const porArticulo = new Map(r.filas.map((f) => [f.articuloId, f]));
    expect(porArticulo.get(conCosto.articulo)).toMatchObject({
      existencia: "3.0000",
      costoUnitario: "2.500000",
      valor: "7.50",
      cantidadSinCosto: "0.0000",
    });
    expect(porArticulo.get(mitad.articulo)).toMatchObject({
      existencia: "20.0000",
      valor: "20.00",
      cantidadSinCosto: "10.0000",
    });
    expect(porArticulo.get(sinCosto.articulo)).toMatchObject({
      existencia: "4.0000",
      costoUnitario: null,
      valor: null,
      cantidadSinCosto: "4.0000",
    });
    expect(r.valorTotal).toBe("27.50");
    expect(r.paresConUnidadesSinCosto).toBe(2);
    expect(r.moneda).toBe("ARS");
  });

  it("el total es la suma de los valores de las filas de TODAS las páginas, sin repetir ni saltear ninguna (más de una página)", async () => {
    const m = await c.escenario();
    const dep = await c.deposito(m);
    const articulos = [];
    for (let i = 0; i < 53; i += 1) articulos.push(await c.articulo(m));
    valorDe(
      await entrada(
        dep,
        articulos.map((a, i) => renglon(a.producto, String(i + 1), "1.333333")),
        m.gerente,
      ),
    );
    const vistos: string[] = [];
    let suma = 0n;
    let total: string | null = null;
    let cursor: unknown;
    let paginas = 0;
    do {
      const pagina = await valorizado(m, { depositoId: dep, despuesDe: cursor });
      paginas += 1;
      total ??= pagina.valorTotal;
      expect(pagina.valorTotal).toBe(total);
      for (const f of pagina.filas) {
        vistos.push(f.articuloId);
        suma += centavos(f.valor ?? "0");
      }
      cursor = pagina.siguiente ?? undefined;
    } while (cursor !== undefined);
    expect(paginas).toBe(2);
    expect(new Set(vistos).size).toBe(53);
    expect(vistos).toHaveLength(53);
    expect(total).not.toBeNull();
    expect(centavos(total ?? "0")).toBe(suma);
  });

  it("el total suma los valores ya redondeados de cada fila, así lo que se ve suma exacto (aunque redondear una sola vez diera otro centavo)", async () => {
    const m = await c.escenario();
    const dep = await c.deposito(m);
    const a = await c.articulo(m);
    const x = await c.articulo(m);
    // 1 × 0,004 = 0,004 → 0,00 en cada fila; redondeado una sola vez, 0,008 sería 0,01.
    valorDe(
      await entrada(
        dep,
        [renglon(a.producto, "1", "0.004"), renglon(x.producto, "1", "0.004")],
        m.gerente,
      ),
    );
    const r = await valorizado(m, { depositoId: dep });
    expect(r.filas.map((f) => f.valor)).toEqual(["0.00", "0.00"]);
    expect(r.valorTotal).toBe("0.00");
  });

  it("respeta el alcance de sucursales (un administrador de una sola sucursal no ve la otra) y un id mal formado no da todo: da vacío", async () => {
    const m = await c.escenario();
    const propio = await c.deposito(m);
    const ajeno = await c.deposito(m, { sucursal: m.otraSucursal });
    const a = await c.articulo(m);
    valorDe(await entrada(propio, [renglon(a.producto, "2", "10")], m.gerente));
    valorDe(await entrada(ajeno, [renglon(a.producto, "5", "10")], m.gerente));
    expect((await valorizado(m, { depositoId: propio })).valorTotal).toBe("20.00");
    expect((await valorizado(m, { depositoId: ajeno })).valorTotal).toBe("50.00");
    const limitado = m.administradorDeUnaSucursal;
    expect((await valorizado(m, { depositoId: propio }, limitado)).valorTotal).toBe("20.00");
    expect(await valorizado(m, { depositoId: ajeno }, limitado)).toMatchObject({
      valorTotal: "0.00",
      filas: [],
      siguiente: null,
    });
    expect(await valorizado(m, { depositoId: "no-es-uuid" })).toMatchObject({
      valorTotal: "0.00",
      filas: [],
    });
    expect(
      await valorizado(m, {
        depositoId: propio,
        despuesDe: { nombreClave: "x", articuloId: "no-es-uuid", depositoId: propio },
      }),
    ).toMatchObject({ valorTotal: "0.00", filas: [] });
  });

  it("la empresa B no ve nada de la A", async () => {
    const a = await c.escenario();
    const otra = await c.escenario();
    const dep = await c.deposito(a);
    const art = await c.articulo(a);
    valorDe(await entrada(dep, [renglon(art.producto, "10", "4")], a.gerente));
    expect(await valorizado(otra, { depositoId: dep }, otra.gerente)).toMatchObject({
      valorTotal: "0.00",
      filas: [],
      paresConUnidadesSinCosto: 0,
    });
    expect(await valorizado(otra, {}, otra.gerente)).toMatchObject({ filas: [] });
  });

  it("repetir la lectura (o hacerla a la vez) da lo mismo y no cambia nada", async () => {
    const m = await c.escenario();
    const dep = await c.deposito(m);
    const a = await c.articulo(m);
    valorDe(await entrada(dep, [renglon(a.producto, "6", "1.5")], m.gerente));
    const primera = await valorizado(m, { depositoId: dep });
    const [x, y] = await Promise.all([
      valorizado(m, { depositoId: dep }),
      valorizado(m, { depositoId: dep }),
    ]);
    expect(x).toEqual(primera);
    expect(y).toEqual(primera);
    expect(await valorizado(m, { depositoId: dep })).toEqual(primera);
  });
});
