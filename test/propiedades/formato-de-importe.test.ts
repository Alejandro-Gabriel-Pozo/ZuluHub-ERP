import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatearImporte as deLaPantalla } from "../../apps/web/ui/patrones/formato-fiscal";
import { mostrarImporte as deLaCajaTipeada } from "../../src/capacidades/experiencia/importe-tipeado";
import { formatearImporte as deLaCarta } from "../../src/capacidades/experiencia/vidriera/vista";
import { importeParaMostrar as delPapel } from "../../src/primitivas/dinero/importe-para-mostrar";
import "./configuracion";

/**
 * Propiedad cruzada del formato de un importe para mostrar (auditoría de invariantes del 18/12/2026, P7; sin unificar funciones ni cambiar lo que ve nadie). Hay CUATRO
 * formas de escribir un importe: el papel del ticket (`importeParaMostrar`: «3.000,00», sin símbolo, rechaza lo raro), la pantalla (`formatearImporte` de formato-fiscal:
 * «$ 3.000,00»), el campo que se tipea (`mostrarImporte`: «3.000,00») y la carta pública (`formatearImporte` de la vidriera: «$ 3.000», centavos solo si no son cero).
 * Son tres usos distintos a propósito. Esta prueba fija LO QUE TIENEN QUE DECIR IGUAL (un importe canónico: sin signo, hasta 9 enteros y hasta 2 decimales) y deja
 * DECLARADO lo que hoy dicen distinto (negativos, más de 2 decimales, lo que no es un importe, más de 9 enteros, un solo decimal en la carta), para que cambiarlo sea
 * una decisión y no un accidente.
 * Previene: que un importe se vea con otra cifra según la pantalla (un cambio de redondeo o de separador en una sola función).
 */

const ENTEROS = fc.integer({ min: 0, max: 999_999_999 }).map(String);
const CENTAVOS = fc.integer({ min: 0, max: 99 }).map((c) => String(c).padStart(2, "0"));
/** Un importe canónico como lo guarda la base: sin signo, hasta 9 enteros y SIEMPRE dos decimales. */
const CANONICO = fc.tuple(ENTEROS, CENTAVOS).map(([e, c]) => `${e}.${c}`);

const delPapelOk = (texto: string): string => {
  const r = delPapel(texto);
  if (!r.ok) throw new Error(`el papel rechazó ${texto}`);
  return r.valor;
};
const carta = (monto: string) => deLaCarta({ monto, moneda: "ARS" });

describe("lo que las cuatro dicen igual: un importe canónico", () => {
  it("el papel, la caja tipeada y la pantalla (sin el «$ ») dan el mismo texto", () => {
    fc.assert(
      fc.property(CANONICO, (monto) => {
        const papel = delPapelOk(monto);
        expect(deLaCajaTipeada(monto)).toBe(papel);
        expect(deLaPantalla(monto)).toBe(`$ ${papel}`);
      }),
    );
  });

  it("la carta dice lo mismo que la pantalla, salvo que quita «,00»", () => {
    fc.assert(
      fc.property(CANONICO, (monto) => {
        const pantalla = deLaPantalla(monto);
        expect(carta(monto)).toBe(pantalla.endsWith(",00") ? pantalla.slice(0, -3) : pantalla);
      }),
    );
  });

  it.each([
    ["0.00", "0,00", "$ 0,00", "$ 0"],
    ["5.00", "5,00", "$ 5,00", "$ 5"],
    ["999.99", "999,99", "$ 999,99", "$ 999,99"],
    ["1000.00", "1.000,00", "$ 1.000,00", "$ 1.000"],
    ["1500.50", "1.500,50", "$ 1.500,50", "$ 1.500,50"],
    ["123456789.00", "123.456.789,00", "$ 123.456.789,00", "$ 123.456.789"],
  ])("vector %s", (monto, papel, pantalla, cartaEsperada) => {
    expect(delPapelOk(monto)).toBe(papel);
    expect(deLaPantalla(monto)).toBe(pantalla);
    expect(carta(monto)).toBe(cartaEsperada);
  });
});

describe("lo que hoy dicen DISTINTO (declarado: cambiarlo es una decisión del dueño)", () => {
  it("un importe sin decimales o con uno: el papel y la pantalla completan a dos; la carta no", () => {
    expect(delPapelOk("5")).toBe("5,00");
    expect(deLaPantalla("5")).toBe("$ 5,00");
    expect(carta("5")).toBe("$ 5");
    expect(delPapelOk("5.5")).toBe("5,50");
    expect(deLaPantalla("5.5")).toBe("$ 5,50");
    expect(carta("5.5")).toBe("$ 5,5");
  });

  it("un negativo: el papel y el campo tipeado no lo admiten; la pantalla antepone el signo al símbolo; la carta lo deja después", () => {
    expect(delPapel("-5.00")).toEqual({ ok: false, error: "IMPORTE_NO_MOSTRABLE" });
    expect(deLaCajaTipeada("-5.00")).toBe("");
    expect(deLaPantalla("-5.00")).toBe("-$ 5,00");
    expect(carta("-5.00")).toBe("$ -5");
  });

  it("más de dos decimales: el papel y el campo tipeado lo rechazan; la pantalla y la carta lo conservan", () => {
    expect(delPapel("1000.999")).toEqual({ ok: false, error: "IMPORTE_NO_MOSTRABLE" });
    expect(deLaCajaTipeada("1000.999")).toBe("");
    expect(deLaPantalla("1000.999")).toBe("$ 1.000,999");
    expect(carta("1000.999")).toBe("$ 1.000,999");
  });

  it("lo que no es un importe: el papel da error, el campo tipeado vacío; la pantalla y la carta devuelven el texto con el símbolo", () => {
    for (const texto of ["abc", "", "1e3"]) {
      expect(delPapel(texto)).toEqual({ ok: false, error: "IMPORTE_NO_MOSTRABLE" });
      expect(deLaCajaTipeada(texto)).toBe("");
      expect(deLaPantalla(texto)).toBe(`$ ${texto}`);
      expect(carta(texto)).toBe(`$ ${texto}`);
    }
  });

  it("más de nueve enteros: solo el papel lo rechaza", () => {
    expect(delPapel("1234567890.00")).toEqual({ ok: false, error: "IMPORTE_NO_MOSTRABLE" });
    expect(deLaPantalla("1234567890.00")).toBe("$ 1.234.567.890,00");
    expect(deLaCajaTipeada("1234567890.00")).toBe("1.234.567.890,00");
  });

  it("la carta usa el código de la moneda cuando no es pesos", () => {
    expect(deLaCarta({ monto: "5.00", moneda: "USD" })).toBe("USD 5");
  });
});
