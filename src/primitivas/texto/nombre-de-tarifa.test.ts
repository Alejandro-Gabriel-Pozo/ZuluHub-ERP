import { describe, expect, it } from "vitest";
import {
  LARGO_MAXIMO_DEL_NOMBRE_DE_FERIADO,
  LARGO_MAXIMO_DEL_NOMBRE_DE_TARIFA,
  nombreDeFeriadoDesdeTexto,
  nombreDeTarifaDesdeTexto,
} from "./nombre-de-tarifa";

describe.each([
  ["tarifa", nombreDeTarifaDesdeTexto, LARGO_MAXIMO_DEL_NOMBRE_DE_TARIFA, "Rack doble"],
  ["feriado", nombreDeFeriadoDesdeTexto, LARGO_MAXIMO_DEL_NOMBRE_DE_FERIADO, "Año nuevo"],
] as const)("nombre de un %s", (_, leer, largo, ejemplo) => {
  it("acepta letras, dígitos y signos permitidos; recorta y colapsa espacios", () => {
    expect(leer(`  ${ejemplo}  `)).toEqual({ ok: true, valor: ejemplo });
    expect(leer("Temporada   alta")).toEqual({ ok: true, valor: "Temporada alta" });
  });

  it("el largo es de 1 a 80: 80 pasa, 81 y vacío no", () => {
    expect(largo).toBe(80);
    expect(leer("a".repeat(80))).toMatchObject({ ok: true });
    expect(leer("a".repeat(81))).toEqual({ ok: false, error: "DEMASIADO_LARGO" });
    expect(leer(" ")).toEqual({ ok: false, error: "VACIO" });
  });

  it("exige al menos una letra y rechaza lo que no está permitido", () => {
    expect(leer("2027")).toEqual({ ok: false, error: "SIN_LETRAS" });
    for (const malo of ["Rack\ndoble", "<b>Rack</b>", "=SUMA(A1)", "Rack 😀"]) {
      expect(leer(malo).ok).toBe(false);
    }
  });
});
