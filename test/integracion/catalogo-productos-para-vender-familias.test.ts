import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  montarCatalogo,
  precioDeBase,
  productoDeBase,
  valorDe,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";
import { nombreUnico } from "./unicos";

/**
 * FAM-3: lo que `productosParaVender` dice de la familia de cada producto, con la base real y los casos de uso de verdad. La familia sale SOLO si está activa y con «Agrupar en el POS»
 * encendido; trae su nombre y el nombre corto de cada miembro; un miembro quitado, una familia de otra empresa o una apagada no aparecen; y la lectura no escribe nada.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("catálogo: la familia de cada producto en el POS (FAM-3)", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  beforeAll(async () => {
    if (base !== null) c = await montarCatalogo(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const DESDE = "2026-01-01T00:00:00Z";
  const vendible = async (e: EscenarioDeCatalogo, nombre: string) => {
    const id = await productoDeBase(c.dueno, e.empresa, { nombre });
    await precioDeBase(c.dueno, { empresa: e.empresa, producto: id, precio: "100", desde: DESDE });
    return id;
  };
  const pedir = async (e: EscenarioDeCatalogo) =>
    valorDe(await c.consultas.productosParaVender(e.gerente, { sucursalId: e.sucursal })).productos;
  const laDe = async (e: EscenarioDeCatalogo, productoId: string) => {
    const p = (await pedir(e)).find((x) => x.id === productoId);
    if (p === undefined) throw new Error("el producto no se ofrece");
    return {
      familia: p.familia,
      nombreEnLaFamilia: p.nombreEnLaFamilia,
      posicion: p.posicionEnLaFamilia,
    };
  };
  /** Una familia con dos productos vendibles; `agruparEnPos` según se pida. */
  async function familiaConDos(e: EscenarioDeCatalogo, agruparEnPos: boolean) {
    const nombre = nombreUnico("Gaseosa");
    const { familiaId } = valorDe(
      await c.casos.crearFamilia(e.gerente, { id: randomUUID(), nombre }),
    );
    const a = await vendible(e, nombreUnico("Coca Zero 500"));
    const b = await vendible(e, nombreUnico("Aquarius Pomelo 500"));
    let version = 1;
    version = valorDe(
      await c.casos.agregarProductoAFamilia(e.gerente, {
        familiaId,
        productoId: a,
        versionEsperada: version,
        nombreEnLaFamilia: "Zero",
      }),
    ).version;
    version = valorDe(
      await c.casos.agregarProductoAFamilia(e.gerente, {
        familiaId,
        productoId: b,
        versionEsperada: version,
      }),
    ).version;
    if (agruparEnPos) {
      version = valorDe(
        await c.casos.editarFamilia(e.gerente, {
          familiaId,
          versionEsperada: version,
          agruparEnPos,
        }),
      ).version;
    }
    return { familiaId, nombre, a, b, version };
  }

  it("con «Agrupar en el POS» encendido cada miembro trae la familia y su nombre corto (o `null` si no tiene)", async () => {
    const e = await c.escenario();
    const f = await familiaConDos(e, true);
    const a = await laDe(e, f.a);
    const b = await laDe(e, f.b);
    expect({ ...a, posicion: typeof a.posicion }).toEqual({
      familia: { id: f.familiaId, nombre: f.nombre, mayorPrecioPrimero: false },
      nombreEnLaFamilia: "Zero",
      posicion: "number",
    });
    expect({ ...b, posicion: typeof b.posicion }).toEqual({
      familia: { id: f.familiaId, nombre: f.nombre, mayorPrecioPrimero: false },
      nombreEnLaFamilia: null,
      posicion: "number",
    });
    // El orden de la familia es el que se armó en su ficha: el primero que se agregó va antes.
    expect(a.posicion ?? 0).toBeLessThan(b.posicion ?? 0);
  });

  it("«Mayor precio primero» (0170): el POS recibe la decisión del servidor en la familia de cada miembro (apagado por defecto, encendido al pedirlo)", async () => {
    const e = await c.escenario();
    const f = await familiaConDos(e, true);
    expect((await laDe(e, f.a)).familia?.mayorPrecioPrimero).toBe(false);
    valorDe(
      await c.casos.editarFamilia(e.gerente, {
        familiaId: f.familiaId,
        versionEsperada: f.version,
        mayorPrecioPrimero: true,
      }),
    );
    expect((await laDe(e, f.a)).familia?.mayorPrecioPrimero).toBe(true);
    expect((await laDe(e, f.b)).familia?.mayorPrecioPrimero).toBe(true);
  });

  it("con el interruptor apagado, o con la familia desactivada, los productos salen sueltos (sin familia)", async () => {
    const e = await c.escenario();
    const apagada = await familiaConDos(e, false);
    expect(await laDe(e, apagada.a)).toEqual({
      familia: null,
      nombreEnLaFamilia: null,
      posicion: null,
    });
    const desactivada = await familiaConDos(e, true);
    valorDe(
      await c.casos.editarFamilia(e.gerente, {
        familiaId: desactivada.familiaId,
        versionEsperada: desactivada.version,
        activa: false,
      }),
    );
    expect(await laDe(e, desactivada.a)).toEqual({
      familia: null,
      nombreEnLaFamilia: null,
      posicion: null,
    });
    expect(await laDe(e, desactivada.b)).toEqual({
      familia: null,
      nombreEnLaFamilia: null,
      posicion: null,
    });
  });

  it("un miembro quitado sale suelto; con un solo miembro vigente la familia ni se lee", async () => {
    const e = await c.escenario();
    const f = await familiaConDos(e, true);
    valorDe(
      await c.casos.quitarProductoDeFamilia(e.gerente, {
        familiaId: f.familiaId,
        productoId: f.b,
        versionEsperada: f.version,
      }),
    );
    expect(await laDe(e, f.b)).toEqual({ familia: null, nombreEnLaFamilia: null, posicion: null });
    expect(await laDe(e, f.a)).toEqual({ familia: null, nombreEnLaFamilia: null, posicion: null });
  });

  it("aislamiento: la familia de una empresa no aparece en la lista de otra (y los de la otra siguen sueltos)", async () => {
    const e = await c.escenario();
    const otra = await c.escenario();
    const f = await familiaConDos(e, true);
    const propio = await vendible(otra, nombreUnico("Producto ajeno"));
    expect(await laDe(otra, propio)).toEqual({
      familia: null,
      nombreEnLaFamilia: null,
      posicion: null,
    });
    expect((await pedir(otra)).some((p) => p.id === f.a || p.id === f.b)).toBe(false);
  });

  it("la lectura repetida da lo mismo y no escribe ni audita", async () => {
    const e = await c.escenario();
    await familiaConDos(e, true);
    const antes = await c.contar(
      "select count(*) as n from auditoria_empresa where empresa_id = $1",
      [e.empresa],
    );
    const una = await pedir(e);
    const rondas = await Promise.all(Array.from({ length: 4 }, () => pedir(e)));
    for (const r of rondas) expect(r).toEqual(una);
    expect(
      await c.contar("select count(*) as n from auditoria_empresa where empresa_id = $1", [
        e.empresa,
      ]),
    ).toBe(antes);
  });
});
