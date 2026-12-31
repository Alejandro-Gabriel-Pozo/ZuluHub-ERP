import { describe, expect, it } from "vitest";
import { periodoDeLaExportacionValido } from "./periodo-de-exportacion";

/** El borde exacto de «12 meses», con los dos extremos incluidos: vale hasta el día ANTERIOR al mismo día del año siguiente. */
describe("periodoDeLaExportacionValido", () => {
  it.each([
    ["un solo día", "2026-12-30", "2026-12-30"],
    ["31/12/2025 al 30/12/2026", "2025-12-31", "2026-12-30"],
    ["un año calendario", "2026-01-01", "2026-12-31"],
    ["con un 29 de febrero adentro (366 días)", "2027-03-01", "2028-02-29"],
    ["desde un 29 de febrero", "2028-02-29", "2029-02-28"],
  ])("entra: %s", (_caso, desde, hasta) => {
    expect(periodoDeLaExportacionValido(desde, hasta)).toBe(true);
  });

  it.each([
    ["el mismo día un año después", "2025-12-30", "2026-12-30"],
    ["un año calendario y un día", "2026-01-01", "2027-01-01"],
    ["desde un 29 de febrero, el 1 de marzo", "2028-02-29", "2029-03-01"],
    ["al revés", "2026-12-30", "2026-12-29"],
  ])("no entra: %s", (_caso, desde, hasta) => {
    expect(periodoDeLaExportacionValido(desde, hasta)).toBe(false);
  });
});
