import { describe, expect, it } from "vitest";
import {
  leerElPedidoDeCrearFamilia,
  leerElPedidoDeRenombrarFamilia,
} from "./entradas-de-nombre-de-familia";

const ID = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const INVALIDO = { ok: false, error: "PEDIDO_INVALIDO" };

describe("leerElPedidoDeCrearFamilia", () => {
  it("acepta la clave de creación y el nombre, tal como se escribió", () => {
    expect(leerElPedidoDeCrearFamilia({ claveDeCreacion: ID, nombre: "  Cafés " })).toEqual({
      ok: true,
      valor: { claveDeCreacion: ID, nombre: "  Cafés " },
    });
  });

  it.each([
    ["sin clave", { nombre: "Cafés" }],
    ["clave que no es un id", { claveDeCreacion: "x", nombre: "Cafés" }],
    ["sin nombre", { claveDeCreacion: ID }],
    ["nombre que no es texto", { claveDeCreacion: ID, nombre: 3 }],
    [
      "una clave de más (la empresa no viaja en el pedido)",
      { claveDeCreacion: ID, nombre: "Cafés", empresaId: ID },
    ],
    [
      "con el estado (no se crea desactivada)",
      { claveDeCreacion: ID, nombre: "Cafés", activa: false },
    ],
    ["no es un objeto", "hola"],
    ["nulo", null],
  ])("rechaza: %s", (_caso, crudo) => {
    expect(leerElPedidoDeCrearFamilia(crudo)).toEqual(INVALIDO);
  });
});

describe("leerElPedidoDeRenombrarFamilia", () => {
  it("acepta la familia, la versión que se vio y el nombre", () => {
    expect(
      leerElPedidoDeRenombrarFamilia({ familiaId: ID, versionEsperada: 3, nombre: "Tés" }),
    ).toEqual({ ok: true, valor: { familiaId: ID, versionEsperada: 3, nombre: "Tés" } });
  });

  it.each([
    ["sin familia", { versionEsperada: 3, nombre: "Tés" }],
    ["familia que no es un id", { familiaId: "x", versionEsperada: 3, nombre: "Tés" }],
    ["sin versión", { familiaId: ID, nombre: "Tés" }],
    ["versión negativa", { familiaId: ID, versionEsperada: -1, nombre: "Tés" }],
    ["sin nombre", { familiaId: ID, versionEsperada: 3 }],
    [
      "con los interruptores (no se cambian acá)",
      { familiaId: ID, versionEsperada: 3, nombre: "Tés", agruparEnPos: true },
    ],
    ["no es un objeto", 7],
  ])("rechaza: %s", (_caso, crudo) => {
    expect(leerElPedidoDeRenombrarFamilia(crudo)).toEqual(INVALIDO);
  });
});
