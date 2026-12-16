import { describe, expect, it } from "vitest";
import { leerElPedidoDeFormaDeVenta } from "./entradas-de-forma-de-venta";

const ID = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";

describe("leerElPedidoDeFormaDeVenta", () => {
  it.each([[[2]], [[4]], [[8]], [[2, 8]], [[8, 2]], [[2, 4, 8]], [[]]])(
    "acepta las porciones %j (la lista vacía es «por unidad»)",
    (porciones) => {
      expect(leerElPedidoDeFormaDeVenta({ productoId: ID, versionEsperada: 3, porciones })).toEqual(
        { ok: true, valor: { productoId: ID, versionEsperada: 3, porciones } },
      );
    },
  );

  it.each([
    ["sin producto", { versionEsperada: 1, porciones: [2] }],
    ["producto que no es un id", { productoId: "x", versionEsperada: 1, porciones: [2] }],
    ["sin porciones (no se alterna)", { productoId: ID, versionEsperada: 1 }],
    ["porciones que no es una lista", { productoId: ID, versionEsperada: 1, porciones: 2 }],
    ["tercios", { productoId: ID, versionEsperada: 1, porciones: [3] }],
    ["sextos", { productoId: ID, versionEsperada: 1, porciones: [6] }],
    ["porción como texto", { productoId: ID, versionEsperada: 1, porciones: ["2"] }],
    ["porción cero", { productoId: ID, versionEsperada: 1, porciones: [0] }],
    ["porciones de más", { productoId: ID, versionEsperada: 1, porciones: [2, 4, 8, 2] }],
    ["sin versión", { productoId: ID, porciones: [2] }],
    ["versión como texto", { productoId: ID, versionEsperada: "1", porciones: [2] }],
    ["versión cero", { productoId: ID, versionEsperada: 0, porciones: [2] }],
    ["versión fraccionaria", { productoId: ID, versionEsperada: 1.5, porciones: [2] }],
    [
      "un paso a mano (el peso no se pide por acá)",
      { productoId: ID, versionEsperada: 1, porciones: [2], pasoMinimo: "0.001" },
    ],
    [
      "una unidad de venta (el peso no se pide por acá)",
      { productoId: ID, versionEsperada: 1, porciones: [2], unidadDeVentaId: "KILOGRAMO" },
    ],
    [
      "la empresa no viaja en el pedido",
      { productoId: ID, versionEsperada: 1, porciones: [2], empresaId: ID },
    ],
    ["no es un objeto", "hola"],
    ["nulo", null],
  ])("rechaza: %s", (_caso, crudo) => {
    expect(leerElPedidoDeFormaDeVenta(crudo)).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
  });
});
