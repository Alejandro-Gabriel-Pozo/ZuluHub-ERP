import { describe, expect, it } from "vitest";
import { leerElPedidoDeEstadoDePromocion } from "../../src/composicion/entradas-de-estado-de-promocion";

/**
 * La entrada de «Desactivar» / «Reactivar» una promoción es una lista de permitidos: solo `promocionId` y `activa`; lo que sobra, falta o no tiene la forma se rechaza entero, sin decir cuál campo.
 * Previene: un pedido que trae la empresa del navegador o que alterna el estado (el doble toque deshace lo hecho).
 */
const ID = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";

describe("entrada de estado de promoción", () => {
  it("acepta el pedido completo", () => {
    expect(leerElPedidoDeEstadoDePromocion({ promocionId: ID, activa: false })).toEqual({
      ok: true,
      valor: { promocionId: ID, activa: false },
    });
  });

  it.each([
    ["sin el estado", { promocionId: ID }],
    ["sin la promoción", { activa: true }],
    ["con una clave de más", { promocionId: ID, activa: true, empresaId: ID }],
    ["con un estado que no es booleano", { promocionId: ID, activa: "false" }],
    ["con un identificador que no lo es", { promocionId: "x", activa: true }],
    ["que no es un objeto", "hola"],
    ["nulo", null],
  ])("rechaza el pedido %s", (_motivo, pedido) => {
    expect(leerElPedidoDeEstadoDePromocion(pedido)).toEqual({
      ok: false,
      error: "PEDIDO_INVALIDO",
    });
  });
});
