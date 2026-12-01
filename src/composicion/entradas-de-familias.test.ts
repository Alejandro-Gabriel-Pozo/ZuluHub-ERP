import { describe, expect, it } from "vitest";
import { leerElPedidoDeEstadoDeFamilia } from "./entradas-de-familias";

const ID = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";

describe("leerElPedidoDeEstadoDeFamilia", () => {
  it.each([true, false])("acepta el estado %s con la versión que se vio", (activa) => {
    expect(leerElPedidoDeEstadoDeFamilia({ familiaId: ID, versionEsperada: 3, activa })).toEqual({
      ok: true,
      valor: { familiaId: ID, versionEsperada: 3, activa },
    });
  });

  it.each([
    ["sin familia", { versionEsperada: 3, activa: true }],
    ["familia que no es un id", { familiaId: "x", versionEsperada: 3, activa: true }],
    ["sin versión", { familiaId: ID, activa: true }],
    ["versión negativa", { familiaId: ID, versionEsperada: -1, activa: true }],
    ["versión decimal", { familiaId: ID, versionEsperada: "3.5", activa: true }],
    ["activa como texto", { familiaId: ID, versionEsperada: 3, activa: "true" }],
    ["sin activa (no se alterna)", { familiaId: ID, versionEsperada: 3 }],
    [
      "una clave de más (la empresa no viaja en el pedido)",
      { familiaId: ID, versionEsperada: 3, activa: true, empresaId: ID },
    ],
    ["no es un objeto", "hola"],
    ["nulo", null],
  ])("rechaza: %s", (_caso, crudo) => {
    expect(leerElPedidoDeEstadoDeFamilia(crudo)).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
  });
});
