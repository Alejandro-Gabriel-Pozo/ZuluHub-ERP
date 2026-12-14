import { describe, expect, it } from "vitest";
import {
  capacidadValida,
  esEncuadreDeTipo,
  fechaDelModulo,
  horaDelModulo,
  mismaCapacidad,
} from "./habitaciones";

const BASE = {
  maximoAdultos: 2,
  maximoMenores: 1,
  plazas: 2,
  plazasEnCamaCompartida: 2,
  maximoCamasExtra: 1,
  maximoCunas: 1,
};

describe("capacidad de un tipo de habitación", () => {
  it("acepta una capacidad válida y devuelve solo los campos conocidos", () => {
    expect(capacidadValida({ ...BASE, sobrante: 9 })).toEqual({ ok: true, valor: BASE });
  });

  it("cada número tiene su rango: los bordes pasan y uno más no", () => {
    for (const [campo, minimo, maximo] of [
      ["maximoAdultos", 1, 99],
      ["maximoMenores", 0, 99],
      ["plazas", 1, 99],
      ["maximoCamasExtra", 0, 9],
      ["maximoCunas", 0, 9],
    ] as const) {
      const grande = {
        ...BASE,
        plazas: 99,
        maximoCamasExtra: 9,
        maximoAdultos: 1,
        maximoMenores: 0,
        plazasEnCamaCompartida: 0,
      };
      expect(capacidadValida({ ...grande, [campo]: minimo }).ok, `${campo} ${minimo}`).toBe(true);
      expect(capacidadValida({ ...grande, [campo]: maximo }).ok, `${campo} ${maximo}`).toBe(true);
      expect(capacidadValida({ ...grande, [campo]: minimo - 1 }), `${campo} bajo`).toEqual({
        ok: false,
        error: "CAPACIDAD_INVALIDA",
      });
      expect(capacidadValida({ ...grande, [campo]: maximo + 1 }), `${campo} alto`).toEqual({
        ok: false,
        error: "CAPACIDAD_INVALIDA",
      });
    }
  });

  it("solo enteros: ni decimales, ni textos, ni faltantes", () => {
    for (const malo of [
      { ...BASE, plazas: 1.5 },
      { ...BASE, plazas: "2" },
      { ...BASE, maximoCunas: undefined },
      { ...BASE, maximoAdultos: Number.NaN },
      { ...BASE, maximoCunas: 1.5 },
      { ...BASE, maximoCamasExtra: 0.5 },
      null,
      "2",
      Object.assign(() => null, BASE),
    ]) {
      expect(capacidadValida(malo)).toEqual({ ok: false, error: "CAPACIDAD_INVALIDA" });
    }
  });

  it("las plazas en cama compartida van de 0 a las plazas", () => {
    expect(capacidadValida({ ...BASE, plazasEnCamaCompartida: 0 }).ok).toBe(true);
    expect(capacidadValida({ ...BASE, plazasEnCamaCompartida: 3 })).toEqual({
      ok: false,
      error: "CAPACIDAD_INVALIDA",
    });
  });

  it("adultos y menores no superan las plazas más las camas extra", () => {
    expect(capacidadValida({ ...BASE, maximoAdultos: 3 }).ok).toBe(true);
    expect(capacidadValida({ ...BASE, maximoAdultos: 4 })).toEqual({
      ok: false,
      error: "CAPACIDAD_INVALIDA",
    });
    expect(capacidadValida({ ...BASE, maximoMenores: 3 }).ok).toBe(true);
    expect(capacidadValida({ ...BASE, maximoMenores: 4 })).toEqual({
      ok: false,
      error: "CAPACIDAD_INVALIDA",
    });
  });

  it("dos capacidades son iguales solo si coinciden los seis números", () => {
    expect(mismaCapacidad(BASE, { ...BASE })).toBe(true);
    for (const campo of Object.keys(BASE) as (keyof typeof BASE)[]) {
      expect(mismaCapacidad(BASE, { ...BASE, [campo]: BASE[campo] + 1 }), campo).toBe(false);
    }
  });
});

describe("encuadre, fechas y horas", () => {
  it("el encuadre es HOSPEDAJE o LOCACION, nada más", () => {
    expect(esEncuadreDeTipo("HOSPEDAJE")).toBe(true);
    expect(esEncuadreDeTipo("LOCACION")).toBe(true);
    for (const malo of ["hospedaje", "", "OTRO", 1, null])
      expect(esEncuadreDeTipo(malo)).toBe(false);
  });

  it("las fechas van del 2000-01-01 al 2200-12-31 y deben existir", () => {
    expect(fechaDelModulo("2000-01-01")).toEqual({ ok: true, valor: "2000-01-01" });
    expect(fechaDelModulo("2200-12-31")).toEqual({ ok: true, valor: "2200-12-31" });
    for (const mala of [
      "1999-12-31",
      "2201-01-01",
      "2026-02-30",
      "2026-1-1",
      20260101,
      null,
      { toString: () => "2026-12-20" },
    ]) {
      expect(fechaDelModulo(mala)).toEqual({ ok: false, error: "FECHA_INVALIDA" });
    }
  });

  it("las horas son HH:MM de 00:00 a 23:59", () => {
    expect(horaDelModulo("00:00")).toEqual({ ok: true, valor: "00:00" });
    expect(horaDelModulo("23:59")).toEqual({ ok: true, valor: "23:59" });
    for (const mala of ["24:00", "14:00:00", "9:00", "", 14, { toString: () => "14:00" }]) {
      expect(horaDelModulo(mala)).toEqual({ ok: false, error: "HORA_INVALIDA" });
    }
  });
});
