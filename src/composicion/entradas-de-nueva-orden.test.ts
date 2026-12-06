import { describe, expect, it } from "vitest";
import { entradaDeNuevaOrden } from "./entradas-de-nueva-orden";

const CLAVE = "11111111-1111-4111-8111-111111111111";
const PRODUCTO = "22222222-2222-4222-8222-222222222222";
const BASE = { clave: CLAVE, productoId: PRODUCTO, cantidad: "2.5" };

describe("la entrada de abrir una orden", () => {
  it("la forma completa pasa; sin «confirmar» no se confirma", () => {
    expect(entradaDeNuevaOrden(BASE)).toEqual({
      ok: true,
      valor: {
        clave: CLAVE,
        productoId: PRODUCTO,
        cantidad: "2.5",
        vence: null,
        confirmar: false,
        respuestaDeConciliacion: null,
      },
    });
    expect(entradaDeNuevaOrden({ ...BASE, confirmar: "" })).toMatchObject({
      ok: true,
      valor: { confirmar: false },
    });
  });

  it("el vencimiento es una fecha AAAA-MM-DD o nada: en blanco es «no se cargó»; cualquier otra forma es dato inválido", () => {
    expect(entradaDeNuevaOrden({ ...BASE, vence: "2027-03-01" })).toMatchObject({
      ok: true,
      valor: { vence: "2027-03-01" },
    });
    expect(entradaDeNuevaOrden({ ...BASE, vence: "" })).toMatchObject({
      ok: true,
      valor: { vence: null },
    });
    for (const vence of ["01/03/2027", "2027-3-1", "2027-03-01T00:00", "mañana", 20270301]) {
      expect(entradaDeNuevaOrden({ ...BASE, vence }).ok, String(vence)).toBe(false);
    }
  });

  it("la respuesta de la conciliación: una cantidad (el 0 incluido), «No sé» o nada; nunca las dos a la vez", () => {
    const respuesta = (extra: Record<string, unknown>) => {
      const r = entradaDeNuevaOrden({ ...BASE, ...extra });
      return r.ok ? r.valor.respuestaDeConciliacion : "INVALIDA";
    };
    expect(respuesta({})).toBeNull();
    expect(respuesta({ cuantoQueda: "", noSe: "" })).toBeNull();
    expect(respuesta({ cuantoQueda: "8" })).toEqual({ tipo: "CONTADO", cantidad: "8" });
    expect(respuesta({ cuantoQueda: "0" })).toEqual({ tipo: "CONTADO", cantidad: "0" });
    expect(respuesta({ cuantoQueda: " 8.5 " })).toEqual({ tipo: "CONTADO", cantidad: "8.5" });
    expect(respuesta({ noSe: "1" })).toEqual({ tipo: "NO_SE" });
    expect(respuesta({ noSe: "1", cuantoQueda: "" })).toEqual({ tipo: "NO_SE" });
    expect(respuesta({ noSe: "1", cuantoQueda: "8" })).toBe("INVALIDA");
    // Un campo de cantidad con solo espacios no es una cantidad: con «No sé» no estorba.
    expect(respuesta({ noSe: "1", cuantoQueda: "   " })).toEqual({ tipo: "NO_SE" });
    // El error dice qué campo corregir.
    expect(entradaDeNuevaOrden({ ...BASE, noSe: "1", cuantoQueda: "8" })).toMatchObject({
      ok: false,
      error: { campo: "cuantoQueda" },
    });
    for (const noSe of ["true", "si", "0", 1, true]) {
      expect(respuesta({ noSe }), String(noSe)).toBe("INVALIDA");
    }
    expect(respuesta({ cuantoQueda: 8 })).toBe("INVALIDA");
  });

  it("«Producir igual» es solo confirmar = «1»", () => {
    expect(entradaDeNuevaOrden({ ...BASE, confirmar: "1" })).toMatchObject({
      ok: true,
      valor: { confirmar: true },
    });
    for (const confirmar of ["true", "si", "0", "11", 1, true]) {
      expect(entradaDeNuevaOrden({ ...BASE, confirmar }).ok).toBe(false);
    }
  });

  it("no lee la empresa, la persona, la sucursal, el depósito ni la unidad del pedido: se descartan", () => {
    const r = entradaDeNuevaOrden({
      ...BASE,
      empresaId: "otra",
      personaId: "otra",
      sucursalId: "otra",
      depositoId: "otro",
      unidadId: "kg",
    });
    expect(r).toEqual({
      ok: true,
      valor: {
        clave: CLAVE,
        productoId: PRODUCTO,
        cantidad: "2.5",
        vence: null,
        confirmar: false,
        respuestaDeConciliacion: null,
      },
    });
  });

  it.each([
    {},
    null,
    "x",
    { ...BASE, clave: "" },
    { ...BASE, clave: "no-es-un-id" },
    { ...BASE, productoId: "" },
    { ...BASE, productoId: "1; drop table" },
    { ...BASE, cantidad: 2 },
    { ...BASE, cantidad: "1".repeat(41) },
    { clave: CLAVE, productoId: PRODUCTO },
  ])("%j no tiene la forma: dato inválido", (crudo) => {
    expect(entradaDeNuevaOrden(crudo).ok).toBe(false);
  });
});
