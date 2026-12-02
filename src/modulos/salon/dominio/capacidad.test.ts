import { describe, expect, it } from "vitest";
import {
  capacidadAlUnir,
  capacidadDeLaSucursal,
  COMENSALES_MAXIMOS,
  comensalesDeCuenta,
  excedeLasSillas,
  porcentajeDeOcupacion,
  SILLAS_MAXIMAS_DE_CUENTA,
  SILLAS_MAXIMAS_DE_MESA,
  sillasDeCuenta,
  sillasDeMesa,
} from "./capacidad";

describe("sillas de una mesa", () => {
  it("acepta de 1 a 40 y rechaza el resto, los decimales y lo que no es número", () => {
    expect(sillasDeMesa(1)).toEqual({ ok: true, valor: 1 });
    expect(sillasDeMesa(SILLAS_MAXIMAS_DE_MESA)).toEqual({ ok: true, valor: 40 });
    for (const malo of [0, 41, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(sillasDeMesa(malo)).toEqual({ ok: false, error: "SILLAS_INVALIDAS" });
    }
  });
  it("las de una cuenta (una unión suma varias mesas) llegan hasta 99", () => {
    expect(sillasDeCuenta(1)).toEqual({ ok: true, valor: 1 });
    expect(sillasDeCuenta(SILLAS_MAXIMAS_DE_CUENTA)).toEqual({ ok: true, valor: 99 });
    for (const malo of [0, 100, 2.5]) {
      expect(sillasDeCuenta(malo)).toEqual({ ok: false, error: "SILLAS_INVALIDAS" });
    }
  });
});

describe("comensales de una cuenta", () => {
  it("acepta de 1 a 99: el cero no mide nada y no hay valor por defecto", () => {
    expect(comensalesDeCuenta(1)).toEqual({ ok: true, valor: 1 });
    expect(comensalesDeCuenta(COMENSALES_MAXIMOS)).toEqual({ ok: true, valor: 99 });
    for (const malo of [0, 100, -3, 2.5, Number.NaN]) {
      expect(comensalesDeCuenta(malo)).toEqual({ ok: false, error: "COMENSALES_INVALIDOS" });
    }
  });
});

describe("exceso de comensales", () => {
  it("más comensales que sillas excede; igual o menos, no; sin sillas cargadas no se puede decir", () => {
    expect(excedeLasSillas(5, 4)).toBe(true);
    expect(excedeLasSillas(4, 4)).toBe(false);
    expect(excedeLasSillas(3, 4)).toBe(false);
    expect(excedeLasSillas(50, null)).toBe(false);
  });
});

describe("unir: sillas y comensales de la mesa unida", () => {
  it("propone la suma de lo que cada cuenta sabe", () => {
    expect(capacidadAlUnir({ comensales: 4, sillas: 4 }, { comensales: 2, sillas: 2 })).toEqual({
      ok: true,
      valor: { sillasSumadas: 6, comensalesSumados: 6, sillas: 6, comensales: 6 },
    });
  });
  it("lo que una cuenta no sabe cuenta cero; sin nada que registrar devuelve ceros", () => {
    expect(
      capacidadAlUnir({ comensales: null, sillas: 4 }, { comensales: null, sillas: null }),
    ).toEqual({
      ok: true,
      valor: { sillasSumadas: 4, comensalesSumados: 0, sillas: 4, comensales: 0 },
    });
    expect(
      capacidadAlUnir({ comensales: null, sillas: null }, { comensales: null, sillas: null }),
    ).toEqual({
      ok: true,
      valor: { sillasSumadas: 0, comensalesSumados: 0, sillas: 0, comensales: 0 },
    });
  });
  it("quien une puede corregir cada número (la suma queda registrada)", () => {
    expect(
      capacidadAlUnir(
        { comensales: 4, sillas: 4 },
        { comensales: 2, sillas: 2 },
        { sillas: 8, comensales: 7 },
      ),
    ).toEqual({
      ok: true,
      valor: { sillasSumadas: 6, comensalesSumados: 6, sillas: 8, comensales: 7 },
    });
  });
  it("una corrección fuera de rango se rechaza", () => {
    const a = { comensales: 1, sillas: 1 };
    expect(capacidadAlUnir(a, a, { sillas: 0 })).toEqual({ ok: false, error: "SILLAS_INVALIDAS" });
    expect(capacidadAlUnir(a, a, { sillas: 100 })).toEqual({
      ok: false,
      error: "SILLAS_INVALIDAS",
    });
    expect(capacidadAlUnir(a, a, { comensales: 0 })).toEqual({
      ok: false,
      error: "COMENSALES_INVALIDOS",
    });
    expect(capacidadAlUnir(a, a, { comensales: 2.5 })).toEqual({
      ok: false,
      error: "COMENSALES_INVALIDOS",
    });
  });
  it("una suma justo en el tope (99) entra sin corregir", () => {
    const a = { comensales: 50, sillas: 50 };
    const b = { comensales: 49, sillas: 49 };
    expect(capacidadAlUnir(a, b)).toEqual({
      ok: true,
      valor: { sillasSumadas: 99, comensalesSumados: 99, sillas: 99, comensales: 99 },
    });
  });
  it("una suma que pasa el tope no se recorta en silencio: hay que corregirla", () => {
    const grande = { comensales: 60, sillas: 60 };
    expect(capacidadAlUnir(grande, grande)).toEqual({ ok: false, error: "SILLAS_INVALIDAS" });
    const muchos = { comensales: 60, sillas: 10 };
    expect(capacidadAlUnir(muchos, muchos)).toEqual({ ok: false, error: "COMENSALES_INVALIDOS" });
    expect(capacidadAlUnir(grande, grande, { sillas: 99, comensales: 99 })).toEqual({
      ok: true,
      valor: { sillasSumadas: 99, comensalesSumados: 99, sillas: 99, comensales: 99 },
    });
  });
});

describe("capacidad de la sucursal", () => {
  it("suma las sillas de las mesas activas; las desactivadas y las sin cargar no suman", () => {
    expect(
      capacidadDeLaSucursal([
        { activa: true, sillas: 4 },
        { activa: true, sillas: 6 },
        { activa: false, sillas: 8 },
        { activa: true, sillas: null },
        { activa: false, sillas: null },
      ]),
    ).toEqual({ sillas: 10, mesasSinSillas: 1 });
    expect(capacidadDeLaSucursal([])).toEqual({ sillas: 0, mesasSinSillas: 0 });
  });
});

describe("porcentaje de ocupación", () => {
  it("«45 de 60 = 75 %» con aritmética entera, redondeo a mitad hacia arriba", () => {
    expect(porcentajeDeOcupacion(45, 60)).toBe(75);
    expect(porcentajeDeOcupacion(1, 3)).toBe(33);
    expect(porcentajeDeOcupacion(2, 3)).toBe(67);
    expect(porcentajeDeOcupacion(1, 8)).toBe(13);
    expect(porcentajeDeOcupacion(0, 10)).toBe(0);
  });
  it("puede pasar de 100 y sin capacidad no hay porcentaje", () => {
    expect(porcentajeDeOcupacion(15, 10)).toBe(150);
    expect(porcentajeDeOcupacion(5, 0)).toBeNull();
    expect(porcentajeDeOcupacion(-1, 10)).toBeNull();
    expect(porcentajeDeOcupacion(1.5, 10)).toBeNull();
  });
});
