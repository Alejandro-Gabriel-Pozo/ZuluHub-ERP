import { describe, expect, it } from "vitest";
import { leerElPedidoDeSaleEnLaCarta } from "../../src/composicion/entradas-de-sale-en-la-carta";

/**
 * La entrada de «Sale en la carta» es una lista de permitidos: solo `promocionId`, `sale` y `seccionId`; lo que sobra, falta o no tiene la forma se rechaza entero. El local NO viaja: lo pone el servidor.
 * Previene: un pedido que trae la empresa o el local del navegador, o que alterna el estado (el doble toque deshace lo hecho).
 */
const ID = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const SECCION = "1c0a7b2f-3d4e-4f60-9b8c-0d1e2f3a4b5c";

describe("entrada de «Sale en la carta»", () => {
  it("acepta el pedido completo, prendido o apagado", () => {
    for (const sale of [true, false]) {
      expect(leerElPedidoDeSaleEnLaCarta({ promocionId: ID, sale, seccionId: SECCION })).toEqual({
        ok: true,
        valor: { promocionId: ID, sale, seccionId: SECCION },
      });
    }
  });

  it.each([
    ["sin el estado", { promocionId: ID, seccionId: SECCION }],
    ["sin la promoción", { sale: true, seccionId: SECCION }],
    ["sin la sección", { promocionId: ID, sale: true }],
    [
      "con el local del navegador",
      { promocionId: ID, sale: true, seccionId: SECCION, sucursalId: ID },
    ],
    [
      "con la empresa del navegador",
      { promocionId: ID, sale: true, seccionId: SECCION, empresaId: ID },
    ],
    ["con un estado que no es booleano", { promocionId: ID, sale: "true", seccionId: SECCION }],
    ["con un identificador que no lo es", { promocionId: "x", sale: true, seccionId: SECCION }],
    ["con una sección que no es un identificador", { promocionId: ID, sale: true, seccionId: "x" }],
    ["que no es un objeto", "hola"],
    ["nulo", null],
  ])("rechaza el pedido %s", (_motivo, pedido) => {
    expect(leerElPedidoDeSaleEnLaCarta(pedido)).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
  });
});
