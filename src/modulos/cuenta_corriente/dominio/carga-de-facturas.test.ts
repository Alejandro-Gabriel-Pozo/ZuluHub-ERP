import { describe, expect, it } from "vitest";
import { facturaSumaDeuda } from "./carga-de-facturas";

/** Previene: descontarle al huésped (o dar por facturado) lo que no va a deber nadie. */
const CORTE = new Date("2026-12-01T03:00:00.000Z");
const si = {
  marca: null,
  clienteId: "c",
  aCuenta: true,
  creadoEn: new Date("2026-12-31T12:00:00Z"),
  corte: CORTE,
  cuentaHabilitada: true,
} as const;

describe("facturaSumaDeuda", () => {
  it("la que la carga va a asentar, o ya asentó", () => {
    expect(facturaSumaDeuda(si)).toBe(true);
    expect(facturaSumaDeuda({ ...si, creadoEn: CORTE })).toBe(true);
    expect(
      facturaSumaDeuda({ ...si, marca: "CARGADA", cuentaHabilitada: false, corte: null }),
    ).toBe(true);
  });
  it("la que no va a sumar deuda en ninguna cuenta, no", () => {
    for (const no of [
      { marca: "SIN_EFECTO" as const },
      { clienteId: null },
      { aCuenta: false },
      { corte: null },
      { creadoEn: new Date("2026-11-30T12:00:00Z") },
      { cuentaHabilitada: false },
    ]) {
      expect(facturaSumaDeuda({ ...si, ...no }), JSON.stringify(Object.keys(no))).toBe(false);
    }
  });
});
