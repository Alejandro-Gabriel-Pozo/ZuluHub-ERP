import { describe, expect, it } from "vitest";
import { ANIOS_DE_SERVICIO, anioDeServicioAdmitido } from "./fecha-civil";

describe("año de una fecha de servicio", () => {
  it.each(["2000-01-01", "2026-12-31", "2200-12-31"])("%s se admite", (fecha) => {
    expect(anioDeServicioAdmitido(fecha)).toBe(true);
  });

  it.each(["26-01-01", "0026-01-01", "1999-12-31", "2201-01-01", "9999-01-01", "20266-01-01", ""])(
    "«%s» no",
    (fecha) => {
      expect(anioDeServicioAdmitido(fecha)).toBe(false);
    },
  );

  it("el rango es el que dice el mensaje de la pantalla", () => {
    expect(ANIOS_DE_SERVICIO).toEqual({ desde: 2000, hasta: 2200 });
  });
});
