import { describe, expect, it } from "vitest";
import {
  armarElPedidoDeLaDiferencia,
  diferenciaVacia,
  puedeRegistrarLaDiferencia,
} from "../../apps/web/ui/plantillas/cierre/modelo-de-la-diferencia";

/** El modelo de «Registrar diferencia»: cuándo se puede enviar y qué viaja. Previene: enviar sin caja, sin sentido o sin motivo, y un importe cero. */
const completa = {
  sesionId: "s",
  sentido: "FALTANTE" as const,
  medioDePagoId: "m",
  cuentaDeCobroId: "",
  importe: "200.50",
  motivo: "Faltó",
};

describe("modelo de la diferencia de un día cerrado", () => {
  it("nace vacía; con una sola caja ya viene elegida", () => {
    expect(diferenciaVacia([{ sesionId: "s1" }])).toEqual({
      sesionId: "s1",
      sentido: "",
      medioDePagoId: "",
      cuentaDeCobroId: "",
      importe: "",
      motivo: "",
    });
    expect(diferenciaVacia([{ sesionId: "s1" }, { sesionId: "s2" }]).sesionId).toBe("");
    expect(diferenciaVacia([]).sesionId).toBe("");
  });

  it("se envía solo con caja, sentido, medio, importe positivo y motivo", () => {
    expect(puedeRegistrarLaDiferencia(completa)).toBe(true);
    for (const falta of [
      { sesionId: "" },
      { sentido: "" as const },
      { medioDePagoId: "" },
      { motivo: "  " },
      { importe: "" },
      { importe: "0" },
      { importe: "0.00" },
      { importe: "-1" },
      { importe: "1,5" },
      { importe: "1.234" },
    ]) {
      expect(puedeRegistrarLaDiferencia({ ...completa, ...falta })).toBe(false);
    }
  });

  it("el pedido lleva la fecha y la sesión; la cuenta vacía viaja como nula", () => {
    expect(armarElPedidoDeLaDiferencia("2026-11-09", completa)).toEqual({
      fechaDeNegocio: "2026-11-09",
      sesionId: "s",
      medioDePagoId: "m",
      cuentaDeCobroId: null,
      sentido: "FALTANTE",
      importe: "200.50",
      motivo: "Faltó",
    });
    expect(
      armarElPedidoDeLaDiferencia("2026-11-09", { ...completa, cuentaDeCobroId: "c" })
        .cuentaDeCobroId,
    ).toBe("c");
  });
});
