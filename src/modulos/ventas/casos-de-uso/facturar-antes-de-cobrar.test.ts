import { describe, expect, it } from "vitest";
import { ESTADOS_DE_TICKET } from "../dominio/estados";
import { importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { estadosFacturables, ticketSeFactura } from "./facturar-antes-de-cobrar";
import { estaSaldado, saldadaQueSeFactura } from "./saldado-del-ticket";

describe("qué estados de ticket se facturan (R-05)", () => {
  it("con la perilla apagada solo el COBRADO; encendida, también el EMITIDO", () => {
    expect(estadosFacturables(false)).toEqual(["COBRADO"]);
    expect(estadosFacturables(true)).toEqual(["EMITIDO", "COBRADO"]);
  });
  it("el ANULADO y la CORTESIA nunca se facturan, con la perilla que sea", () => {
    for (const perilla of [false, true]) {
      expect(ticketSeFactura("ANULADO", perilla, undefined)).toBe(false);
      expect(ticketSeFactura("CORTESIA", perilla, undefined)).toBe(false);
    }
  });
  it("el EMITIDO se factura solo con la perilla encendida y el COBRADO siempre", () => {
    expect(ticketSeFactura("EMITIDO", false, undefined)).toBe(false);
    expect(ticketSeFactura("EMITIDO", true, undefined)).toBe(true);
    expect(ticketSeFactura("COBRADO", false, undefined)).toBe(true);
    expect(ticketSeFactura("COBRADO", true, undefined)).toBe(true);
  });
  it("lista blanca: ningún estado fuera de EMITIDO y COBRADO entra (falla cerrado ante un estado nuevo)", () => {
    const permitidos = new Set(["EMITIDO", "COBRADO"]);
    for (const estado of ESTADOS_DE_TICKET) {
      expect(ticketSeFactura(estado, true, undefined), estado).toBe(permitidos.has(estado));
    }
  });
});

describe("la venta a cuenta saldada desde la cuenta (dueño, 26/12/2026)", () => {
  const de = (
    pendiente: string,
    cobrado = "0.00",
    notaDeCredito = "0.00",
    compensado = "0.00",
  ) => ({
    pendiente: importeDesdeTexto(ARS, pendiente),
    cobrado: importeDesdeTexto(ARS, cobrado),
    notaDeCredito: importeDesdeTexto(ARS, notaDeCredito),
    compensado: importeDesdeTexto(ARS, compensado),
  });

  it("saldada con plata o por compensación se factura sin la perilla", () => {
    expect(ticketSeFactura("EMITIDO", false, de("0.00", "100.00"))).toBe(true);
    expect(ticketSeFactura("EMITIDO", false, de("0.00", "0.00", "0.00", "100.00"))).toBe(true);
    expect(ticketSeFactura("EMITIDO", false, de("0.00", "0.00", "99.99", "0.01"))).toBe(true);
  });

  it("solo con nota de crédito, o con algo por saldar, no", () => {
    expect(ticketSeFactura("EMITIDO", false, de("0.00", "0.00", "100.00"))).toBe(false);
    expect(ticketSeFactura("EMITIDO", false, de("0.01", "99.99"))).toBe(false);
    // Saldada por algo que no es ninguna de las tres formas (un ajuste): no.
    expect(ticketSeFactura("EMITIDO", false, de("0.00"))).toBe(false);
    expect(saldadaQueSeFactura(undefined)).toBe(false);
    expect(estaSaldado(undefined)).toBe(false);
  });

  it("el saldado nunca habilita un anulado ni una cortesía", () => {
    expect(ticketSeFactura("ANULADO", false, de("0.00", "100.00"))).toBe(false);
    expect(ticketSeFactura("CORTESIA", false, de("0.00", "100.00"))).toBe(false);
  });
});
