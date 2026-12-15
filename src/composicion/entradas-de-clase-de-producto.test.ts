import { describe, expect, it } from "vitest";
import { leerElPedidoDeClaseDeProducto } from "./entradas-de-clase-de-producto";

const ID = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";

describe("leerElPedidoDeClaseDeProducto", () => {
  it.each(["VENDIBLE", "REVENTA"] as const)("acepta la clase %s", (claseNueva) => {
    expect(
      leerElPedidoDeClaseDeProducto({ productoId: ID, claseNueva, versionEsperada: 3 }),
    ).toEqual({ ok: true, valor: { productoId: ID, claseNueva, versionEsperada: 3 } });
  });

  it.each([
    ["sin producto", { claseNueva: "REVENTA", versionEsperada: 1 }],
    ["producto que no es un id", { productoId: "x", claseNueva: "REVENTA", versionEsperada: 1 }],
    ["sin clase (no se alterna)", { productoId: ID, versionEsperada: 1 }],
    ["otra clase", { productoId: ID, claseNueva: "INSUMO", versionEsperada: 1 }],
    ["clase en minúscula", { productoId: ID, claseNueva: "reventa", versionEsperada: 1 }],
    ["sin versión", { productoId: ID, claseNueva: "REVENTA" }],
    ["versión como texto", { productoId: ID, claseNueva: "REVENTA", versionEsperada: "1" }],
    ["versión cero", { productoId: ID, claseNueva: "REVENTA", versionEsperada: 0 }],
    ["versión fraccionaria", { productoId: ID, claseNueva: "REVENTA", versionEsperada: 1.5 }],
    ["versión negativa", { productoId: ID, claseNueva: "REVENTA", versionEsperada: -1 }],
    [
      "una clave de más (la empresa no viaja en el pedido)",
      { productoId: ID, claseNueva: "REVENTA", versionEsperada: 1, empresaId: ID },
    ],
    ["no es un objeto", "hola"],
    ["nulo", null],
  ])("rechaza: %s", (_caso, crudo) => {
    expect(leerElPedidoDeClaseDeProducto(crudo)).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
  });
});
