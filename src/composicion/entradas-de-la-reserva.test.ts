import { describe, expect, it } from "vitest";
import {
  leerElPedidoDeCancelarUnaEstadia,
  leerElPedidoDeUnaEstadia,
} from "./entradas-de-la-reserva";

const ID = "11111111-1111-4111-8111-111111111111";

describe("entradas de la pantalla «Reserva» (DEC-RES-046)", () => {
  it("una estadía lleva solo su id: lo demás que mande el navegador (empresa, persona, sucursal) no se lee", () => {
    const r = leerElPedidoDeUnaEstadia({
      estadiaId: ID,
      empresaId: "x",
      sucursalId: "y",
      personaId: "z",
    });
    expect(r).toEqual({ ok: true, valor: { estadiaId: ID } });
  });

  it("cancelar lleva el id y el motivo, y nada más", () => {
    const r = leerElPedidoDeCancelarUnaEstadia({
      estadiaId: ID,
      motivo: "No viaja",
      empresaId: "x",
    });
    expect(r).toEqual({ ok: true, valor: { estadiaId: ID, motivo: "No viaja" } });
  });

  it("un pedido sin la forma pedida es el pedido inválido (el genérico): sin id, id mal formado, sin motivo o motivo que no es texto", () => {
    for (const crudo of [undefined, null, {}, { estadiaId: "no-es-un-id" }, { estadiaId: 7 }]) {
      expect(leerElPedidoDeUnaEstadia(crudo)).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
    }
    for (const crudo of [
      { estadiaId: ID },
      { motivo: "No viaja" },
      { estadiaId: ID, motivo: 7 },
      { estadiaId: ID, motivo: "x".repeat(1001) },
      { estadiaId: "no-es-un-id", motivo: "No viaja" },
    ]) {
      expect(leerElPedidoDeCancelarUnaEstadia(crudo)).toEqual({
        ok: false,
        error: "PEDIDO_INVALIDO",
      });
    }
  });
});
