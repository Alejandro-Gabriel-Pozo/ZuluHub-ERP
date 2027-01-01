import { describe, expect, it } from "vitest";
import { importeDesdeTexto } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { estaCerrado, motivosDelFolio, motivosVisibles } from "./motivos-del-folio";

const imp = (texto: string) => importeDesdeTexto(ARS, texto);
const factura = (id: string) => ({ comprobanteId: id, clienteId: "c", pendiente: imp("100.00") });
const motivos = (directo: string, aCuenta = [] as string[], nochesSinPrecio = 0) =>
  motivosDelFolio({ directo: imp(directo), aCuenta: aCuenta.map(factura), nochesSinPrecio });

describe("estado del folio", () => {
  it("cerrado solo con la salida registrada y sin motivos; cancelada o no presentada, sin deuda, cierran", () => {
    for (const estado of ["FINALIZADA", "CANCELADA", "NO_SHOW"]) {
      expect(estaCerrado(estado, motivos("0.00"))).toBe(true);
      expect(estaCerrado(estado, motivos("0.01"))).toBe(false);
    }
    expect(estaCerrado("EN_CASA", motivos("0.00"))).toBe(false);
    expect(estaCerrado("CONFIRMADA", motivos("0.00"))).toBe(false);
  });

  it("lo abren la plata que falta, la plata a favor, lo que está a cuenta y las noches sin precio", () => {
    expect(motivos("500.00").map((m) => m.tipo)).toEqual(["FALTA_COBRAR"]);
    expect(motivos("-500.00")).toEqual([{ tipo: "A_FAVOR", importe: imp("500.00") }]);
    expect(motivos("0.00", ["a"]).map((m) => m.tipo)).toEqual(["A_CUENTA"]);
    expect(motivos("0.00", [], 2)).toEqual([{ tipo: "SIN_PRECIO", noches: 2 }]);
  });

  it("sin ver cuentas corrientes no salen ni la factura, ni el cliente, ni el importe de lo que está a cuenta", () => {
    const todos = motivos("500.00", ["a", "b"], 1);
    expect(motivosVisibles(todos, true)).toBe(todos);
    expect(motivosVisibles(todos, false)).toEqual([
      { tipo: "FALTA_COBRAR", importe: imp("500.00") },
      { tipo: "RESTO_A_CUENTA" },
      { tipo: "SIN_PRECIO", noches: 1 },
    ]);
    expect(motivosVisibles(motivos("500.00"), false).map((m) => m.tipo)).toEqual(["FALTA_COBRAR"]);
  });
});
