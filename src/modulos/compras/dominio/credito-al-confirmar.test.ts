import { describe, expect, it } from "vitest";
import { creditoAlConfirmar } from "./credito-al-confirmar";

const IMPORTES = [{ iva: "210.00", ivaComputable: "200.00" }, { iva: "10.50" }];

describe("el crédito fiscal al confirmar (DEC-COM-272)", () => {
  it("un responsable inscripto suma lo computable y, donde no hay, el IVA", () => {
    expect(creditoAlConfirmar("RESPONSABLE_INSCRIPTO", IMPORTES)).toBe("210.50");
  });

  it("un computable en cero no se reemplaza por el IVA", () => {
    expect(
      creditoAlConfirmar("RESPONSABLE_INSCRIPTO", [{ iva: "21.00", ivaComputable: "0.00" }]),
    ).toBe("0.00");
  });

  it("un importe ilegible suma cero", () => {
    expect(creditoAlConfirmar("RESPONSABLE_INSCRIPTO", [{ iva: "x" }, { iva: "1.00" }])).toBe(
      "1.00",
    );
  });

  it("sin importes es cero; cualquier otra condición no tiene crédito", () => {
    expect(creditoAlConfirmar("RESPONSABLE_INSCRIPTO", [])).toBe("0.00");
    expect(creditoAlConfirmar("MONOTRIBUTO", IMPORTES)).toBe("0.00");
    expect(creditoAlConfirmar("", IMPORTES)).toBe("0.00");
  });
});
