import { describe, expect, it } from "vitest";
import {
  entradaDeAnularOrden,
  entradaDeCrearOrden,
  entradaDeListarOrdenes,
  entradaDeOrden,
} from "./entradas-de-ordenes";

const ID = "11111111-1111-4111-8111-111111111111";
const OTRO = "22222222-2222-4222-8222-222222222222";
const linea = { productoId: ID, cantidad: "10", precio: "12.5" };
const crear = (extra: Record<string, unknown> = {}) => ({
  clave: OTRO,
  proveedorId: ID,
  sucursalId: OTRO,
  entrega: "2026-12-10",
  lineas: [linea],
  ...extra,
});

describe("entradaDeCrearOrden: lista de permitidos", () => {
  it("toma lo declarado; el precio y la entrega en blanco son «no hay», nunca cero", () => {
    expect(entradaDeCrearOrden(crear())).toEqual({
      ok: true,
      valor: {
        clave: OTRO,
        proveedorId: ID,
        sucursalId: OTRO,
        entrega: "2026-12-10",
        lineas: [{ productoId: ID, cantidad: "10", precio: "12.5" }],
      },
    });
    expect(
      entradaDeCrearOrden(
        crear({
          sucursalId: null,
          entrega: "",
          lineas: [{ productoId: ID, cantidad: "1", precio: "" }],
        }),
      ),
    ).toMatchObject({
      ok: true,
      valor: { sucursalId: null, entrega: null, lineas: [{ precio: null }] },
    });
    expect(
      entradaDeCrearOrden({
        clave: OTRO,
        proveedorId: ID,
        lineas: [{ productoId: ID, cantidad: "1" }],
      }),
    ).toMatchObject({
      ok: true,
      valor: { sucursalId: null, entrega: null, lineas: [{ precio: null }] },
    });
  });

  it("la empresa, la persona, el estado o el número de más no entran", () => {
    for (const extra of [
      { empresaId: ID },
      { personaId: ID },
      { estado: "PEDIDA" },
      { numero: 1 },
    ]) {
      expect(entradaDeCrearOrden(crear(extra)).ok).toBe(false);
    }
    expect(entradaDeCrearOrden(crear({ lineas: [{ ...linea, descripcion: "x" }] })).ok).toBe(false);
  });

  it("sin líneas, con cantidad o precio como número, con ids que no son UUID o con una fecha mal escrita no pasa", () => {
    for (const malo of [
      { lineas: [] },
      { lineas: [{ ...linea, cantidad: 10 }] },
      { lineas: [{ ...linea, precio: 12.5 }] },
      { lineas: [{ ...linea, productoId: "no" }] },
      { clave: "no" },
      { proveedorId: "no" },
      { sucursalId: "no" },
      { entrega: "10/12/2026" },
    ]) {
      expect(entradaDeCrearOrden(crear(malo)).ok).toBe(false);
    }
  });
});

describe("entradaDeOrden y entradaDeAnularOrden", () => {
  it("pedir y mirar llevan solo el id de la orden (UUID)", () => {
    expect(entradaDeOrden({ ordenId: ID })).toEqual({ ok: true, valor: { ordenId: ID } });
    expect(entradaDeOrden({ ordenId: "no" }).ok).toBe(false);
    expect(entradaDeOrden({ ordenId: ID, empresaId: OTRO }).ok).toBe(false);
  });

  it("anular lleva el id y el motivo escrito; sin motivo o con algo de más no pasa", () => {
    expect(entradaDeAnularOrden({ ordenId: ID, motivo: "Se pidió dos veces" })).toEqual({
      ok: true,
      valor: { ordenId: ID, motivo: "Se pidió dos veces" },
    });
    expect(entradaDeAnularOrden({ ordenId: ID }).ok).toBe(false);
    expect(entradaDeAnularOrden({ ordenId: ID, motivo: "x", estado: "ANULADA" }).ok).toBe(false);
  });
});

describe("entradaDeListarOrdenes: el cursor", () => {
  const CURSOR = `2026-11-27 12:00:00.123456+00|${ID}`;
  it("sin cursor es la primera página; uno bien formado se toma; uno mal formado rechaza el pedido", () => {
    expect(entradaDeListarOrdenes({})).toEqual({ ok: true, valor: { despuesDe: null } });
    expect(entradaDeListarOrdenes({ despues: "" })).toEqual({
      ok: true,
      valor: { despuesDe: null },
    });
    expect(entradaDeListarOrdenes({ despues: CURSOR })).toEqual({
      ok: true,
      valor: { despuesDe: CURSOR },
    });
    expect(entradaDeListarOrdenes({ despues: "cualquier cosa" }).ok).toBe(false);
  });
});
