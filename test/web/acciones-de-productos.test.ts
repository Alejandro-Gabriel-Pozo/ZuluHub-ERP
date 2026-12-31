import { describe, expect, it, vi } from "vitest";

/**
 * El archivo `"use server"` de los productos (`apps/web/app/s/app/acciones-de-productos.ts`): fino a propósito. Exporta dos funciones asíncronas y delega en
 * `servidor/ficha-de-producto.ts` (con el id y la versión ligados por la página) y en `servidor/alta-de-producto.ts` (con la clave de creación ligada por la página) y el formulario tal cual: la empresa y la persona las fija el servidor, no la acción.
 */
vi.mock("server-only", () => ({}));
const delegadas = vi.hoisted(() => ({ llamadas: [] as unknown[][], altas: [] as unknown[][] }));
vi.mock("../../apps/web/servidor/ficha-de-producto", () => ({
  guardarLaFicha: (...args: unknown[]) => {
    delegadas.llamadas.push(args);
    return Promise.resolve({ error: null });
  },
}));
vi.mock("../../apps/web/servidor/precios-de-producto", () => ({
  cambiarElPrecio: (...args: unknown[]) => {
    delegadas.llamadas.push(["precio", ...args]);
    return Promise.resolve({ error: null });
  },
}));
vi.mock("../../apps/web/servidor/precios-por-medida", () => ({
  cambiarLosPreciosDeLasMedidas: (...args: unknown[]) => {
    delegadas.llamadas.push(["medidas", ...args]);
    return Promise.resolve({ error: null });
  },
}));
vi.mock("../../apps/web/servidor/alta-de-producto", () => ({
  darDeAltaElProducto: (...args: unknown[]) => {
    delegadas.altas.push(args);
    return Promise.resolve({ error: null });
  },
}));

import * as acciones from "../../apps/web/app/s/app/acciones-de-productos";

describe("la acción de servidor de los productos expuesta a Next", () => {
  it("exporta solo guardarFichaAccion, cambiarPrecioAccion y crearProductoAccion, asíncronas", () => {
    expect(Object.keys(acciones)).toEqual([
      "guardarFichaAccion",
      "cambiarPrecioAccion",
      "crearProductoAccion",
      "cambiarPreciosPorMedidaAccion",
    ]);
    expect(acciones.guardarFichaAccion.constructor.name).toBe("AsyncFunction");
    expect(acciones.cambiarPrecioAccion.constructor.name).toBe("AsyncFunction");
    expect(acciones.crearProductoAccion.constructor.name).toBe("AsyncFunction");
  });

  it("los precios por medida delegan con lo ligado por la página (producto, clave, medidas) y el formulario, sin el estado anterior", async () => {
    delegadas.llamadas.length = 0;
    const datos = new FormData();
    const medidas = [{ opcionId: "o", precioIdEsperado: null }];
    expect(
      await acciones.cambiarPreciosPorMedidaAccion(
        "p-1",
        "clave-1",
        medidas,
        { error: null },
        datos,
      ),
    ).toEqual({ error: null });
    expect(delegadas.llamadas).toEqual([
      ["medidas", { productoId: "p-1", claveDelCambio: "clave-1", medidas }, datos],
    ]);
  });

  it("delega con el id, la versión, el control visto y el formulario, sin el estado anterior", async () => {
    delegadas.llamadas.length = 0;
    const datos = new FormData();
    datos.set("nombre", "Milanesa");
    expect(
      await acciones.guardarFichaAccion("id-1", 4, true, false, { error: null }, datos),
    ).toEqual({
      error: null,
    });
    expect(delegadas.llamadas).toEqual([["id-1", 4, true, false, datos]]);
  });

  it("el precio delega con el producto, la clave del cambio, la fila vista y el formulario, sin el estado anterior", async () => {
    delegadas.llamadas.length = 0;
    const datos = new FormData();
    datos.set("precio", "14000.00");
    expect(
      await acciones.cambiarPrecioAccion("id-1", "clave-1", "visto-1", { error: null }, datos),
    ).toEqual({ error: null });
    expect(delegadas.llamadas).toEqual([["precio", "id-1", "clave-1", "visto-1", datos]]);
  });

  it("el alta delega con la clave de creación que ligó la página y el formulario, sin el estado anterior", async () => {
    const datos = new FormData();
    datos.set("nombre", "Milanesa");
    expect(await acciones.crearProductoAccion("clave-1", { error: null }, datos)).toEqual({
      error: null,
    });
    expect(delegadas.altas).toEqual([["clave-1", datos]]);
  });
});
