import { describe, expect, it } from "vitest";
import { importeATexto } from "../../../primitivas/dinero/importe";
import { importeDeLaCuota } from "./importe-de-la-cuota";

/** Previene: una cuota que difiere en un centavo del ticket que la cobra, una cuota de cero y una que no entra en la base. */
describe("el importe de una cuota", () => {
  it.each([
    ["100", "100.00"],
    ["9.995", "10.00"],
    ["9.994999", "9.99"],
    ["0.005", "0.01"],
    ["999999999.99", "999999999.99"],
  ])("precio %s → %s", (precio, esperado) => {
    const importe = importeDeLaCuota(precio);
    expect(importe === null ? null : importeATexto(importe)).toBe(esperado);
  });

  it.each([null, "0", "0.004999", "999999999.995", "1000000000"])(
    "precio %s → no hay cuota",
    (p) => {
      expect(importeDeLaCuota(p)).toBeNull();
    },
  );
});
