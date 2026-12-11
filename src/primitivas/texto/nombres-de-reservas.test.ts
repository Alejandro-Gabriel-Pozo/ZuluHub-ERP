import { describe, expect, it } from "vitest";
import {
  LARGO_MAXIMO_DEL_NOMBRE_DE_HABITACION,
  nombreDeHabitacionDesdeTexto,
} from "./nombre-de-habitacion";
import {
  LARGO_MAXIMO_DEL_NOMBRE_DE_TIPO_DE_HABITACION,
  nombreDeTipoDeHabitacionDesdeTexto,
} from "./nombre-de-tipo-de-habitacion";

describe("nombre de un tipo de habitación", () => {
  it("acepta letras, dígitos y signos permitidos; recorta y colapsa espacios", () => {
    expect(nombreDeTipoDeHabitacionDesdeTexto("  Suite   con vista ")).toEqual({
      ok: true,
      valor: "Suite con vista",
    });
    expect(nombreDeTipoDeHabitacionDesdeTexto("Cabaña 4 personas")).toMatchObject({ ok: true });
  });

  it("el largo es de 1 a 80: 80 pasa, 81 y vacío no", () => {
    expect(LARGO_MAXIMO_DEL_NOMBRE_DE_TIPO_DE_HABITACION).toBe(80);
    expect(nombreDeTipoDeHabitacionDesdeTexto("a".repeat(80))).toMatchObject({ ok: true });
    expect(nombreDeTipoDeHabitacionDesdeTexto("a".repeat(81))).toEqual({
      ok: false,
      error: "DEMASIADO_LARGO",
    });
    expect(nombreDeTipoDeHabitacionDesdeTexto(" ")).toEqual({ ok: false, error: "VACIO" });
  });

  it("exige al menos una letra", () => {
    expect(nombreDeTipoDeHabitacionDesdeTexto("101")).toEqual({ ok: false, error: "SIN_LETRAS" });
  });

  it("lista de permitidos: rechaza control, marcas, fórmulas y emojis", () => {
    for (const malo of [
      "Doble\nvista",
      "<b>Doble</b>",
      "=SUMA(A1)",
      "-Doble",
      "Doble 😀",
      "Doble ¿?",
    ]) {
      expect(nombreDeTipoDeHabitacionDesdeTexto(malo), malo).toEqual({
        ok: false,
        error: "CARACTER_PROHIBIDO",
      });
    }
  });
});

describe("nombre de una habitación", () => {
  it("puede ser solo un número (la mayoría de los hoteles numera)", () => {
    expect(nombreDeHabitacionDesdeTexto(" 101 ")).toEqual({ ok: true, valor: "101" });
    expect(nombreDeHabitacionDesdeTexto("PB 3")).toMatchObject({ ok: true });
  });

  it("el largo es de 1 a 80: 80 pasa, 81 y vacío no", () => {
    expect(LARGO_MAXIMO_DEL_NOMBRE_DE_HABITACION).toBe(80);
    expect(nombreDeHabitacionDesdeTexto("1".repeat(80))).toMatchObject({ ok: true });
    expect(nombreDeHabitacionDesdeTexto("1".repeat(81))).toEqual({
      ok: false,
      error: "DEMASIADO_LARGO",
    });
    expect(nombreDeHabitacionDesdeTexto("")).toEqual({ ok: false, error: "VACIO" });
  });

  it("lista de permitidos: rechaza control, marcas y fórmulas", () => {
    for (const malo of ["10\t1", "<101>", "+101", "101 😀"]) {
      expect(nombreDeHabitacionDesdeTexto(malo), malo).toEqual({
        ok: false,
        error: "CARACTER_PROHIBIDO",
      });
    }
  });
});
