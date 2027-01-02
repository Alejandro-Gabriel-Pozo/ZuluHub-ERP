import { describe, expect, it } from "vitest";
import { esHuella, inicioDeVentana } from "./ventanas";

describe("ventanas de los contadores", () => {
  const ahora = new Date("2027-01-02T03:04:05.006Z"); // sábado

  it("la hora, la medianoche y el lunes UTC", () => {
    expect(inicioDeVentana("HORA", ahora).toISOString()).toBe("2027-01-02T03:00:00.000Z");
    expect(inicioDeVentana("DIA", ahora).toISOString()).toBe("2027-01-02T00:00:00.000Z");
    expect(inicioDeVentana("SEMANA", ahora).toISOString()).toBe("2026-12-28T00:00:00.000Z");
  });

  it("el primer instante de la ventana es su propio inicio", () => {
    const lunes = new Date("2026-12-28T00:00:00.000Z");
    expect(inicioDeVentana("SEMANA", lunes).toISOString()).toBe(lunes.toISOString());
  });

  it("la huella es hex de 64 en minúsculas", () => {
    expect(esHuella("a".repeat(64))).toBe(true);
    expect(esHuella("a".repeat(63))).toBe(false);
    expect(esHuella("a".repeat(65))).toBe(false);
    expect(esHuella("A".repeat(64))).toBe(false);
    expect(esHuella(undefined)).toBe(false);
  });
});
