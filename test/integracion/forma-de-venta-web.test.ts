import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  cambiarLaFormaDeVentaDelProducto,
  type DependenciasDeFormaDeVentaWeb,
} from "../../src/composicion/forma-de-venta-web";
import {
  grupoDeBase,
  montarCatalogo,
  precioDeBase,
  productoDeBase,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";

/**
 * «Cómo se vende» (solo fracciones) desde la web (`forma-de-venta-web.ts`) contra una base real y los roles reales: gerente y administrador pueden, el operador no; sin la perilla del plan, un producto de
 * otra empresa o un pedido mal formado salen como el genérico sin escribir; el peso no se puede pedir por esta puerta; y las dos reglas que no se negocian: repetir no duplica (la segunda es `yaEstaba`, una sola
 * entrada de auditoría) y dos pedidos a la vez sobre la misma versión se ponen en fila (uno gana, el otro no escribe).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });
const GENERICO = "CATALOGO_ACCION_NO_PERMITIDA";

describe.skipIf(base === null)("cambiar cómo se vende un producto desde la web", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  let apagada: Awaited<ReturnType<typeof montarCatalogo>>;
  let d: DependenciasDeFormaDeVentaWeb;
  let dApagada: DependenciasDeFormaDeVentaWeb;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCatalogo(base, { fraccionesYPeso: true });
    apagada = await montarCatalogo(base, { conexiones: 4 });
    d = { casosDeUso: () => c.casos, respuesta: { registrar: () => undefined } };
    dApagada = { casosDeUso: () => apagada.casos, respuesta: { registrar: () => undefined } };
  });
  afterAll(async () => {
    if (base === null) return;
    await c.cerrar();
    await apagada.cerrar();
  });

  const producto = (e: EscenarioDeCatalogo, extra: Record<string, unknown> = {}) =>
    productoDeBase(c.dueno, e.empresa, { clase: "VENDIBLE", ...extra });
  const cambiar = (
    contexto: EscenarioDeCatalogo["gerente"],
    productoId: string,
    porciones: unknown,
    versionEsperada = 1,
    deps = d,
  ) => cambiarLaFormaDeVentaDelProducto(deps, contexto, { productoId, versionEsperada, porciones });
  const codigoDe = (r: { ok: boolean; error?: { codigo: string } }) =>
    r.ok ? "OK" : r.error?.codigo;
  const forma = async (id: string) =>
    (
      await c.dueno.query<{
        unidad_de_venta_id: string;
        paso_minimo: string;
        porciones_ofrecidas: number[];
        version: number;
      }>(
        "select unidad_de_venta_id, paso_minimo::text, porciones_ofrecidas, version from producto where id = $1",
        [id],
      )
    ).rows[0];
  const auditorias = async (e: EscenarioDeCatalogo) =>
    (await c.auditoria(e.empresa, "PRODUCTO_FORMA_DE_VENTA_CAMBIADA")).length;

  it("el gerente y el administrador ponen fracciones; el operador no; el paso sale de la porción más fina", async () => {
    const e = await c.escenario();
    const a = await producto(e);
    expect(await cambiar(e.gerente, a, [2, 8])).toEqual({
      ok: true,
      dato: { productoId: a, version: 2, yaEstaba: false },
    });
    expect(await forma(a)).toMatchObject({
      unidad_de_venta_id: "UNIDAD",
      paso_minimo: "0.1250",
      porciones_ofrecidas: [2, 8],
    });
    expect(await cambiar(e.administrador, a, [4], 2)).toMatchObject({
      ok: true,
      dato: { version: 3, yaEstaba: false },
    });
    expect((await forma(a))?.paso_minimo).toBe("0.2500");
    const b = await producto(e);
    expect(codigoDe(await cambiar(e.operador, b, [2]))).not.toBe("OK");
    expect(await forma(b)).toMatchObject({ porciones_ofrecidas: [], version: 1 });
    expect(await auditorias(e)).toBe(2);
  });

  it("limitado a sus sucursales: no cambia la forma de venta y se dice por qué", async () => {
    const e = await c.escenario();
    const id = await producto(e);
    expect(codigoDe(await cambiar(e.administradorDeUnaSucursal, id, [2]))).toBe(
      "CATALOGO_NECESITA_TODAS_LAS_SUCURSALES",
    );
    expect(await forma(id)).toMatchObject({ porciones_ofrecidas: [], version: 1 });
  });

  it("una lista vacía vuelve a «por unidad» (paso 1) y no pide la perilla", async () => {
    const e = await c.escenario();
    const a = await producto(e);
    expect((await cambiar(e.gerente, a, [2])).ok).toBe(true);
    expect(await cambiar(e.gerente, a, [], 2)).toMatchObject({ ok: true, dato: { version: 3 } });
    expect(await forma(a)).toMatchObject({ paso_minimo: "1.0000", porciones_ofrecidas: [] });
  });

  it("sin la perilla del plan no se ponen fracciones: el genérico, sin escribir ni auditar", async () => {
    const e = await apagada.escenario();
    const id = await productoDeBase(apagada.dueno, e.empresa, { clase: "VENDIBLE" });
    const r = await cambiar(e.gerente, id, [2, 8], 1, dApagada);
    expect(codigoDe(r)).toBe(GENERICO);
    expect(
      (
        await apagada.dueno.query<{ n: string }>(
          "select count(*)::text as n from producto where id = $1 and version = 1 and cardinality(porciones_ofrecidas) = 0",
          [id],
        )
      ).rows[0]?.n,
    ).toBe("1");
    expect((await apagada.auditoria(e.empresa, "PRODUCTO_FORMA_DE_VENTA_CAMBIADA")).length).toBe(0);
  });

  it("un producto de otra empresa, uno que no existe y un pedido mal formado salen igual: el genérico", async () => {
    const e = await c.escenario();
    const otra = await c.escenario();
    const ajeno = await producto(otra);
    expect(codigoDe(await cambiar(e.gerente, ajeno, [2]))).toBe(GENERICO);
    expect(codigoDe(await cambiar(e.gerente, "00000000-0000-4000-8000-000000000000", [2]))).toBe(
      GENERICO,
    );
    expect(codigoDe(await cambiar(e.gerente, ajeno, [3]))).toBe(GENERICO);
    expect(
      codigoDe(
        await cambiarLaFormaDeVentaDelProducto(d, e.gerente, {
          productoId: ajeno,
          versionEsperada: 1,
          porciones: [2],
          empresaId: e.empresa,
        }),
      ),
    ).toBe(GENERICO);
    expect(await forma(ajeno)).toMatchObject({ porciones_ofrecidas: [], version: 1 });
  });

  it("el peso no se puede pedir por esta puerta: ni unidad ni paso a mano viajan, y fracciones en un producto por peso es el genérico", async () => {
    const e = await c.escenario();
    const porPeso = await producto(e, { unidadBase: "GRAMO", dimension: "MASA" });
    expect(
      codigoDe(
        await cambiarLaFormaDeVentaDelProducto(d, e.gerente, {
          productoId: porPeso,
          versionEsperada: 1,
          porciones: [2],
          unidadDeVentaId: "KILOGRAMO",
          pasoMinimo: "0.001",
        }),
      ),
    ).toBe(GENERICO);
    expect(codigoDe(await cambiar(e.gerente, porPeso, [2]))).toBe(GENERICO);
    expect(await forma(porPeso)).toMatchObject({ unidad_de_venta_id: "GRAMO", version: 1 });
    expect(await auditorias(e)).toBe(0);
  });

  it("con una variante de tamaño activa las fracciones se rechazan con el genérico y no se escribe nada (16/12/2026)", async () => {
    const e = await c.escenario();
    const id = await producto(e);
    await grupoDeBase(c.dueno, e.empresa, id, { clase: "VARIANTE", esTamano: true });
    expect(codigoDe(await cambiar(e.gerente, id, [2]))).toBe(GENERICO);
    expect(await forma(id)).toMatchObject({ porciones_ofrecidas: [], version: 1 });
    expect(await auditorias(e)).toBe(0);
  });

  it("porciones repetidas o una versión vieja salen como el genérico y no cambian nada", async () => {
    const e = await c.escenario();
    const id = await producto(e);
    expect(codigoDe(await cambiar(e.gerente, id, [2, 2]))).toBe(GENERICO);
    expect(codigoDe(await cambiar(e.gerente, id, [2], 9))).toBe(GENERICO);
    expect(await forma(id)).toMatchObject({ porciones_ofrecidas: [], version: 1 });
    expect(await auditorias(e)).toBe(0);
  });

  it("repetir el mismo pedido (doble clic) no duplica ni deshace: una sola escritura y una sola auditoría; el orden de las porciones no importa", async () => {
    const e = await c.escenario();
    const id = await producto(e);
    expect(await cambiar(e.gerente, id, [2, 8])).toMatchObject({
      ok: true,
      dato: { yaEstaba: false },
    });
    expect(await cambiar(e.gerente, id, [8, 2])).toMatchObject({
      ok: true,
      dato: { version: 2, yaEstaba: true },
    });
    expect(await forma(id)).toMatchObject({ porciones_ofrecidas: [2, 8], version: 2 });
    expect(await auditorias(e)).toBe(1);
  });

  it("los precios vigentes se vuelven a cargar con el paso nuevo y el importe de la unidad no cambia", async () => {
    const e = await c.escenario();
    const id = await producto(e);
    await precioDeBase(c.dueno, {
      empresa: e.empresa,
      producto: id,
      precio: "9000",
      desde: "2026-01-01T00:00:00Z",
    });
    expect((await cambiar(e.gerente, id, [2, 8])).ok).toBe(true);
    const filas = (
      await c.dueno.query<{ igual: boolean; paso: string }>(
        "select precio = 9000 as igual, paso_minimo::text as paso from precio_de_venta where producto_id = $1",
        [id],
      )
    ).rows;
    // La fila vieja (paso 1) queda; la nueva lleva el paso derivado y el mismo importe de la unidad.
    expect(filas.map((f) => f.paso).sort()).toEqual(["0.1250", "1.0000"]);
    expect(filas.every((f) => f.igual)).toBe(true);
  });

  it("dos pedidos distintos a la vez sobre la misma versión: uno gana y el otro no escribe", async () => {
    const e = await c.escenario();
    const id = await producto(e);
    c.armarBarrera(2);
    let resultados;
    try {
      resultados = await Promise.all([
        cambiar(e.gerente, id, [2]),
        cambiar(e.administrador, id, [8]),
      ]);
    } finally {
      c.soltarBarrera();
    }
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(resultados.filter((r) => !r.ok).map(codigoDe)).not.toContain("OK");
    const final = await forma(id);
    expect(final?.version).toBe(2);
    expect([JSON.stringify([2]), JSON.stringify([8])]).toContain(
      JSON.stringify(final?.porciones_ofrecidas),
    );
    expect(await auditorias(e)).toBe(1);
  });
});
