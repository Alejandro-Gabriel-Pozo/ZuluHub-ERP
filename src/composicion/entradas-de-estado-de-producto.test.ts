import { describe, expect, it } from "vitest";
import { leerElPedidoDeEstadoDeProducto } from "./entradas-de-estado-de-producto";

const ID = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";

describe("leerElPedidoDeEstadoDeProducto", () => {
  it.each([true, false])("acepta el estado %s", (activo) => {
    expect(leerElPedidoDeEstadoDeProducto({ productoId: ID, activo })).toEqual({
      ok: true,
      valor: { productoId: ID, activo },
    });
  });

  it.each([
    ["sin producto", { activo: true }],
    ["producto que no es un id", { productoId: "x", activo: true }],
    ["activo como texto", { productoId: ID, activo: "true" }],
    ["sin activo (no se alterna)", { productoId: ID }],
    [
      "una clave de más (la empresa no viaja en el pedido)",
      { productoId: ID, activo: true, empresaId: ID },
    ],
    ["no es un objeto", "hola"],
    ["nulo", null],
  ])("rechaza: %s", (_caso, crudo) => {
    expect(leerElPedidoDeEstadoDeProducto(crudo)).toEqual({
      ok: false,
      error: "PEDIDO_INVALIDO",
    });
  });
});
