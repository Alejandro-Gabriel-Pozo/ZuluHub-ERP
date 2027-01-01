import { describe, expect, it } from "vitest";
import {
  cobroDescuentaLaFactura,
  faltaCobrarDirecto,
  type CobroDeLaSalida,
  type CubiertoEnElLibro,
  type FacturaPasadaACuenta,
} from "./falta-cobrar-directo";

/** Previene: avisar en falso lo que paga una empresa, o dejar de avisar lo que todavía no está en ninguna cuenta. */

const AYER = new Date("2026-12-30T12:00:00Z");
const HOY = new Date("2026-12-31T12:00:00Z");
const factura = (extra: Partial<FacturaPasadaACuenta> = {}): FacturaPasadaACuenta => ({
  comprobanteId: "f1",
  clienteId: "empresa",
  creadoEn: HOY,
  aCuenta: "3000.00",
  aCuentaEsElTotal: true,
  acreditado: "0.00",
  ...extra,
});
const cobro = (extra: Partial<CobroDeLaSalida> = {}): CobroDeLaSalida => ({
  cobroId: "c1",
  clienteId: "empresa",
  total: "500.00",
  devuelto: "0.00",
  anulado: false,
  creadoEn: AYER,
  ...extra,
});
const SIN_SENAS = new Set<string>();
const falta = (
  saldo: string,
  facturas: readonly FacturaPasadaACuenta[],
  cobros: readonly CobroDeLaSalida[] = [],
  senas: ReadonlySet<string> = SIN_SENAS,
  enElLibro: CubiertoEnElLibro = new Map(),
) => faltaCobrarDirecto(saldo, facturas, cobros, senas, enElLibro);

describe("lo que falta cobrar al salir", () => {
  it("sin facturas a cuenta es el saldo; a favor o en cero, nada", () => {
    expect(falta("200.00", [])).toBe("200.00");
    expect(falta("-10.00", [])).toBe("0.00");
  });
  it("lo facturado a una empresa no se le reclama a quien sale; lo cargado después, sí", () => {
    expect(falta("3000.00", [factura()])).toBe("0.00");
    expect(falta("3400.00", [factura()])).toBe("400.00");
  });
  it("con importe a cuenta declarado descuenta solo ese importe", () => {
    expect(falta("3000.00", [factura({ aCuenta: "1000.00", aCuentaEsElTotal: false })])).toBe(
      "2000.00",
    );
  });
  it("lo cobrado antes a quien recibe la factura no baja dos veces", () => {
    // Saldo 2500 = 3000 de la factura menos 500 cobrados: en la cuenta quedan 2500.
    expect(falta("2500.00", [factura()], [cobro()])).toBe("0.00");
    expect(falta("2900.00", [factura()], [cobro()])).toBe("400.00");
    // Cobrado al huésped (otro receptor): la empresa debe el total.
    expect(falta("2900.00", [factura()], [cobro({ clienteId: "huesped" })])).toBe("0.00");
  });
  it("un cobro descuenta una sola factura, la más vieja", () => {
    const vieja = factura({ aCuenta: "300.00", creadoEn: HOY });
    const nueva = factura({
      comprobanteId: "f2",
      aCuenta: "1000.00",
      creadoEn: new Date("2026-12-31T13:00:00Z"),
    });
    // 1300 facturados, 500 cobrados: quedan 800 en la cuenta.
    expect(falta("800.00", [nueva, vieja], [cobro()])).toBe("0.00");
    expect(falta("900.00", [nueva, vieja], [cobro()])).toBe("100.00");
  });
  it("una nota de crédito achica lo que quedó a cuenta", () => {
    expect(falta("3000.00", [factura({ acreditado: "200.00" })])).toBe("200.00");
    expect(falta("3000.00", [factura({ acreditado: "5000.00" })])).toBe("3000.00");
  });
  it("con la factura cargada vale lo que el libro dice que cubre hoy, no la fecha ni el cliente", () => {
    const libro = (importe: string): CubiertoEnElLibro =>
      new Map([["f1", new Map(importe === "0.00" ? [] : [["c1", importe]])]]);
    const con = (saldo: string, l: CubiertoEnElLibro) =>
      falta(saldo, [factura()], [cobro()], SIN_SENAS, l);
    // Aplicada: la empresa debe 2500. Deshecha: vuelve a deber 3000 y al huésped le falta menos.
    expect(con("2900.00", libro("500.00"))).toBe("400.00");
    expect(con("2900.00", libro("0.00"))).toBe("0.00");
    expect(con("3400.00", libro("0.00"))).toBe("400.00");
  });
  it("lo que un cobro ya cubre de una cargada no se vuelve a contar en una sin cargar", () => {
    const cargada = factura({ aCuenta: "1000.00" });
    const sinCargar = factura({ comprobanteId: "f2", aCuenta: "1000.00" });
    const libro: CubiertoEnElLibro = new Map([["f1", new Map([["c1", "500.00"]])]]);
    // 2000 facturados y 500 usados UNA vez: quedan 1500 en cuenta.
    expect(falta("1600.00", [cargada, sinCargar], [cobro()], SIN_SENAS, libro)).toBe("100.00");
  });
  it("qué cobro descuenta una factura", () => {
    const f = factura();
    expect(cobroDescuentaLaFactura(cobro(), f, SIN_SENAS)).toBe(true);
    for (const malo of [
      cobro({ anulado: true }),
      cobro({ devuelto: "1.00" }),
      cobro({ clienteId: "otro" }),
      cobro({ creadoEn: new Date("2027-01-01T00:00:00Z") }),
    ]) {
      expect(cobroDescuentaLaFactura(malo, f, SIN_SENAS)).toBe(false);
    }
    expect(cobroDescuentaLaFactura(cobro(), f, new Set(["c1"]))).toBe(false);
  });
});
