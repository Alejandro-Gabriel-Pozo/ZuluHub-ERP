import { describe, expect, it } from "vitest";
import { leerElPedidoDeGuardarPromocion } from "../../src/composicion/entradas-de-promocion";

/**
 * El pedido de «Editar» es una lista de permitidos: solo `promocionId`, `versionId`, `versionEsperada` y los lugares; la empresa, el nombre y el precio no viajan. Previene: un pedido que cambie el nombre o
 * el precio por esta puerta, que traiga la empresa del navegador o que mande una versión esperada que no es un entero.
 */
const U1 = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const U2 = "1c0a7b2f-3d4e-4f60-9b8c-0d1e2f3a4b5c";
const U3 = "2d1b8c3a-4e5f-4071-8c9d-1e2f3a4b5c6d";
const FIJO = { tipo: "FIJO", cantidad: 1, productoId: U3, varianteOpcionId: null };
const PEDIDO = { promocionId: U1, versionId: U2, versionEsperada: 3, componentes: [FIJO] };

describe("entrada de «Editar» una promoción", () => {
  it("acepta el pedido y lo entrega con la forma del caso de uso", () => {
    expect(leerElPedidoDeGuardarPromocion(PEDIDO)).toEqual({
      ok: true,
      valor: { productoId: U1, versionId: U2, versionEsperada: 3, componentes: [FIJO] },
    });
  });

  it("la versión esperada puede llegar como texto de dígitos", () => {
    const r = leerElPedidoDeGuardarPromocion({ ...PEDIDO, versionEsperada: "7" });
    expect(r.ok && r.valor.versionEsperada).toBe(7);
  });

  it("acepta un lugar «a elegir» con platos de varias secciones", () => {
    const lista = {
      tipo: "ELECCION_EN_LISTA",
      cantidad: 2,
      platos: [{ productoId: U3, varianteOpcionId: null, opcionIds: [], medidas: [] }],
    };
    expect(leerElPedidoDeGuardarPromocion({ ...PEDIDO, componentes: [lista] }).ok).toBe(true);
  });

  it.each([
    ["con el nombre", { ...PEDIDO, nombre: "Otro" }],
    ["con el precio", { ...PEDIDO, precio: "1" }],
    ["con la empresa", { ...PEDIDO, empresaId: U1 }],
    ["con el id como `id`", { id: U1, versionId: U2, versionEsperada: 3, componentes: [FIJO] }],
    ["sin la versión esperada", { promocionId: U1, versionId: U2, componentes: [FIJO] }],
    ["con una versión esperada negativa", { ...PEDIDO, versionEsperada: -1 }],
    ["con una versión esperada decimal", { ...PEDIDO, versionEsperada: "3.5" }],
    ["con una versión esperada con exponente", { ...PEDIDO, versionEsperada: "1e3" }],
    ["con un id que no es uuid", { ...PEDIDO, promocionId: "no-es-uuid" }],
    ["con una versión nueva que no es uuid", { ...PEDIDO, versionId: "x" }],
    ["sin lugares", { ...PEDIDO, componentes: [] }],
    ["con más de 20 lugares", { ...PEDIDO, componentes: Array.from({ length: 21 }, () => FIJO) }],
    ["con un lugar con una clave de más", { ...PEDIDO, componentes: [{ ...FIJO, sobra: 1 }] }],
    ["con un lugar de otro tipo", { ...PEDIDO, componentes: [{ ...FIJO, tipo: "OTRO" }] }],
    ["que no es un objeto", "texto"],
    ["nulo", null],
  ])("rechaza un pedido %s", (_caso, pedido) => {
    expect(leerElPedidoDeGuardarPromocion(pedido)).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
  });
});
