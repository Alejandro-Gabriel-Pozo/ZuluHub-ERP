import { describe, expect, it } from "vitest";
import {
  leerElPedidoDeCambiarElProducto,
  leerElPedidoDeCancelarUnaEstadia,
  leerElPedidoDeEditarLaEstadia,
  leerElPedidoDeReprogramarLaEstadia,
  leerElPedidoDeUnaEstadia,
  leerElPedidoDeVincularLaEstadia,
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

describe("entradas de modificar una habitación (DEC-RES-049)", () => {
  const INVALIDO = { ok: false, error: "PEDIDO_INVALIDO" };

  it("editar lee los datos del huésped, la estadía y la versión; el importe, la nota, la empresa o la sucursal que mande el navegador no se leen", () => {
    const r = leerElPedidoDeEditarLaEstadia({
      estadiaId: ID,
      versionEsperada: 3,
      titular: "Pérez, Ana",
      telefono: "+5492994123456",
      adultos: "2",
      menores: "0",
      importePactado: "1",
      nota: "x",
      empresaId: "y",
    });
    expect(r).toEqual({
      ok: true,
      valor: {
        estadiaId: ID,
        versionEsperada: 3,
        titular: "Pérez, Ana",
        telefono: "+5492994123456",
        email: undefined,
        documentoTipo: undefined,
        documentoNumero: undefined,
        adultos: 2,
        menores: 0,
      },
    });
    if (r.ok) expect(Object.keys(r.valor)).not.toContain("importePactado");
  });

  it("editar sin la forma pedida es inválido: sin versión, personas que no son uno o dos dígitos, sin titular", () => {
    const bien = { estadiaId: ID, versionEsperada: 1, titular: "A", adultos: "1", menores: "0" };
    for (const crudo of [
      { ...bien, versionEsperada: undefined },
      { ...bien, versionEsperada: "1.5" },
      { ...bien, adultos: "-1" },
      { ...bien, adultos: "123" },
      { ...bien, menores: 1 },
      { ...bien, titular: undefined },
      { ...bien, estadiaId: "no-es-un-id" },
    ]) {
      expect(leerElPedidoDeEditarLaEstadia(crudo)).toEqual(INVALIDO);
    }
  });

  it("reprogramar lleva la estadía, la versión, la salida y (si viene) la entrada; nunca la habitación", () => {
    expect(
      leerElPedidoDeReprogramarLaEstadia({
        estadiaId: ID,
        versionEsperada: 2,
        entrada: "2026-12-14",
        salida: "2026-12-16",
        habitacionId: ID,
      }),
    ).toEqual({
      ok: true,
      valor: { estadiaId: ID, versionEsperada: 2, entrada: "2026-12-14", salida: "2026-12-16" },
    });
    expect(
      leerElPedidoDeReprogramarLaEstadia({
        estadiaId: ID,
        versionEsperada: 2,
        salida: "2026-12-16",
      }),
    ).toEqual({
      ok: true,
      valor: { estadiaId: ID, versionEsperada: 2, entrada: undefined, salida: "2026-12-16" },
    });
    for (const crudo of [
      { estadiaId: ID, versionEsperada: 2 },
      { estadiaId: ID, versionEsperada: 2, salida: "16/12/2026" },
      { estadiaId: ID, versionEsperada: 2, entrada: "", salida: "2026-12-16" },
    ]) {
      expect(leerElPedidoDeReprogramarLaEstadia(crudo)).toEqual(INVALIDO);
    }
  });

  it("cambiar el producto lleva el armado y, si viene, la cama (ids); vincular lleva la estadía y el cliente", () => {
    expect(
      leerElPedidoDeCambiarElProducto({ estadiaId: ID, versionEsperada: 1, armadoId: ID }),
    ).toEqual({
      ok: true,
      valor: { estadiaId: ID, versionEsperada: 1, armadoId: ID, camaId: undefined },
    });
    expect(
      leerElPedidoDeCambiarElProducto({ estadiaId: ID, versionEsperada: 1, armadoId: "x" }),
    ).toEqual(INVALIDO);
    expect(leerElPedidoDeVincularLaEstadia({ estadiaId: ID, parteId: ID, reservaId: ID })).toEqual({
      ok: true,
      valor: { estadiaId: ID, parteId: ID },
    });
    expect(leerElPedidoDeVincularLaEstadia({ estadiaId: ID, parteId: "" })).toEqual(INVALIDO);
  });
});
