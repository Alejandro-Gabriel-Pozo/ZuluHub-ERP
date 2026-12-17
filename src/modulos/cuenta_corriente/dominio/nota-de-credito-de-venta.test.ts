import { describe, expect, it } from "vitest";
import { importeATexto, importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { FORMA_DE_CLAVE } from "../../../primitivas/libro/clave";
import {
  claveDeLaImputacionDeLaNota,
  claveDeLaNotaImputada,
  claveDelExcedenteDeLaNota,
  repartirLaNotaDeCredito,
} from "./nota-de-credito-de-venta";

const ars = (t: string) => importeDesdeTexto(ARS, t);
const reparto = (nota: string, pendiente: string) => {
  const r = repartirLaNotaDeCredito(ars(nota), ars(pendiente));
  if (!r.ok) return r.error;
  return [importeATexto(r.valor.imputado), importeATexto(r.valor.excedente)];
};

describe("repartirLaNotaDeCredito", () => {
  it("una nota menor que lo pendiente baja la deuda por su importe y no deja saldo a favor", () => {
    expect(reparto("300.00", "1000.00")).toEqual(["300.00", "0.00"]);
  });
  it("una nota igual a lo pendiente la salda justo", () => {
    expect(reparto("1000.00", "1000.00")).toEqual(["1000.00", "0.00"]);
  });
  it("una nota que supera lo pendiente: imputa lo pendiente y la diferencia queda a favor, al centavo", () => {
    expect(reparto("1000.01", "1000.00")).toEqual(["1000.00", "0.01"]);
    expect(reparto("500.00", "120.50")).toEqual(["120.50", "379.50"]);
  });
  it("un ticket ya cobrado (nada pendiente): toda la nota queda a favor, sin imputar", () => {
    expect(reparto("250.00", "0.00")).toEqual(["0.00", "250.00"]);
  });
  it("siempre imputado + excedente = nota", () => {
    for (const [n, p] of [
      ["0.01", "0.00"],
      ["99999.99", "1.23"],
      ["10.00", "10.00"],
    ] as const) {
      const r = repartirLaNotaDeCredito(ars(n), ars(p));
      if (!r.ok) throw new Error("no debía fallar");
      expect(r.valor.imputado.unidades + r.valor.excedente.unidades).toBe(ars(n).unidades);
    }
  });
  it("rechaza una nota no positiva, un pendiente negativo y monedas distintas", () => {
    expect(reparto("0.00", "10.00")).toBe("IMPORTE_INVALIDO");
    expect(reparto("-1.00", "10.00")).toBe("IMPORTE_INVALIDO");
    expect(reparto("10.00", "-0.01")).toBe("IMPORTE_INVALIDO");
    const usd = { ...ars("5.00"), moneda: "USD" } as never;
    expect(repartirLaNotaDeCredito(ars("10.00"), usd)).toEqual({
      ok: false,
      error: "IMPORTE_INVALIDO",
    });
  });
});

describe("claves de la nota de crédito", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  it("son deterministas, distintas entre sí y con la forma de clave del libro", () => {
    const claves = [
      claveDeLaNotaImputada(id),
      claveDeLaImputacionDeLaNota(id),
      claveDelExcedenteDeLaNota(id),
    ];
    expect(new Set(claves).size).toBe(3);
    for (const c of claves) expect(c).toMatch(FORMA_DE_CLAVE);
    expect(claveDeLaNotaImputada(id)).toBe(claveDeLaNotaImputada(id));
    expect(claveDeLaNotaImputada(id)).not.toBe(
      claveDeLaNotaImputada("22222222-2222-4222-8222-222222222222"),
    );
  });
});
