import { describe, expect, it } from "vitest";
import {
  armarLaCapacidadDeLaMesa,
  esCantidadDePersonas,
  pasaDeLasSillas,
  sumaParaUnir,
  textosDeLaCapacidad,
} from "../../apps/web/ui/plantillas/salon/modelo-de-la-capacidad";

/**
 * Lo que la ficha de la mesa y «Unir» saben de la capacidad operativa (dueño, 02/12/2026; DEC-SAL-011): los textos aprobados, el aviso de exceso que nunca bloquea y la suma que se propone al unir.
 * Previene: un texto inventado, un botón apagado por duda donde el servidor decide, y una suma que cuente de más lo que una mesa no sabe.
 */
describe("modelo de la capacidad", () => {
  it("los textos son los aprobados con DEC-SAL-011 y «Guardar» el de siempre", () => {
    expect(textosDeLaCapacidad()).toEqual({
      sillas: "Sillas",
      comensales: "Comensales",
      hayMasComensalesQueSillas: "Hay más comensales que sillas",
      guardar: "Guardar",
    });
  });

  it("una cantidad de personas son uno o dos dígitos y no cero; lo demás no se ofrece guardar", () => {
    for (const bueno of ["1", "9", "10", "99"])
      expect(esCantidadDePersonas(bueno), bueno).toBe(true);
    for (const malo of ["", "0", "00", "100", "-1", "1.5", " 3", "a", "3 "]) {
      expect(esCantidadDePersonas(malo), malo).toBe(false);
    }
  });

  it("avisa solo con más comensales que sillas; sin sillas cargadas o sin un número no dice nada", () => {
    expect(pasaDeLasSillas("5", 4)).toBe(true);
    expect(pasaDeLasSillas("4", 4)).toBe(false);
    expect(pasaDeLasSillas("3", 4)).toBe(false);
    expect(pasaDeLasSillas("50", null)).toBe(false);
    expect(pasaDeLasSillas("", 4)).toBe(false);
    expect(pasaDeLasSillas("abc", 4)).toBe(false);
  });

  it("la suma al unir cuenta lo que cada mesa sabe y deja vacío lo que no hay que proponer", () => {
    expect(sumaParaUnir({ sillas: 2, comensales: 2 }, { sillas: 4, comensales: 3 })).toEqual({
      sillas: "6",
      comensales: "5",
    });
    expect(
      sumaParaUnir({ sillas: 2, comensales: null }, { sillas: null, comensales: null }),
    ).toEqual({
      sillas: "2",
      comensales: "",
    });
    expect(sumaParaUnir({ sillas: null, comensales: null }, undefined)).toEqual({
      sillas: "",
      comensales: "",
    });
  });

  it("arma la capacidad de la mesa con sus sillas, su ocupación y lo que se sabe de cada mesa por id", () => {
    const c = armarLaCapacidadDeLaMesa(
      { sillas: 4, ocupacion: { comensales: 3, sillas: 4, excedeLasSillas: false, version: 2 } },
      [{ mesaId: "m5", sillas: 6, comensales: null }],
    );
    expect(c.sillas).toBe(4);
    expect(c.ocupacion?.version).toBe(2);
    expect(c.deLasMesas).toEqual({ m5: { sillas: 6, comensales: null } });
    expect(c.textos.sillas).toBe("Sillas");
  });
});
