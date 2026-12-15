import { describe, expect, it } from "vitest";
import { leerElPedidoDeNoOfrecer } from "./entradas-de-no-ofrecer";

const ID = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";

describe("leerElPedidoDeNoOfrecer", () => {
  it.each([
    ["PRODUCTO", true],
    ["PRODUCTO", false],
    ["FAMILIA", true],
    ["FAMILIA", false],
  ] as const)("acepta el renglón %s con fuera=%s", (tipo, fuera) => {
    expect(leerElPedidoDeNoOfrecer({ renglon: { tipo, id: ID }, fuera })).toEqual({
      ok: true,
      valor: { renglon: { tipo, id: ID }, fuera },
    });
  });

  it.each([
    ["sin renglón", { fuera: true }],
    ["renglón sin id", { renglon: { tipo: "PRODUCTO" }, fuera: true }],
    ["id que no es un id", { renglon: { tipo: "PRODUCTO", id: "x" }, fuera: true }],
    ["tipo fuera del conjunto", { renglon: { tipo: "SECCION", id: ID }, fuera: true }],
    ["tipo en minúscula", { renglon: { tipo: "producto", id: ID }, fuera: true }],
    ["fuera como texto", { renglon: { tipo: "PRODUCTO", id: ID }, fuera: "true" }],
    ["sin fuera (no se alterna)", { renglon: { tipo: "PRODUCTO", id: ID } }],
    [
      "una clave de más (el local no viaja en el pedido)",
      { renglon: { tipo: "PRODUCTO", id: ID }, fuera: true, sucursalId: ID },
    ],
    [
      "una clave de más dentro del renglón",
      { renglon: { tipo: "PRODUCTO", id: ID, empresaId: ID }, fuera: true },
    ],
    ["no es un objeto", "hola"],
    ["nulo", null],
  ])("rechaza: %s", (_caso, crudo) => {
    expect(leerElPedidoDeNoOfrecer(crudo)).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
  });
});
