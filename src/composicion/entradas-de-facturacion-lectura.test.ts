import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ErrorDeValor } from "../primitivas/cantidad/errores";
import {
  aFecha,
  convertir,
  decimal,
  entero,
  identificador,
  leer,
  texto,
} from "./entradas-de-facturacion-lectura";

/** Cómo se lee un pedido: el error de forma con su campo (sin texto del esquema ni valor recibido) y la conversión con las primitivas. Lo usan las acciones de facturación, de configuración y de stock. */
describe("leer", () => {
  it("dado un pedido con la forma, cuando se lee, entonces devuelve el dato tal cual", () => {
    expect(leer(z.object({ a: z.string() }).strict(), { a: "x" })).toEqual({
      ok: true,
      valor: { a: "x" },
    });
  });

  it("dado un campo mal, cuando se lee, entonces el error lleva su nombre y nada del valor recibido", () => {
    const r = leer(z.object({ a: z.object({ b: z.string() }) }), { a: { b: 7 } });
    expect(r).toStrictEqual({
      ok: false,
      error: { codigo: "FISCAL_DATOS_INVALIDOS", campo: "a.b" },
    });
    expect(JSON.stringify(r)).not.toContain("7");
  });

  it("dado un renglón de una lista mal, cuando se lee, entonces el campo cuenta desde 1 y dice «renglonN»", () => {
    const forma = z.object({ renglones: z.array(z.object({ cantidad: z.string() })) });
    const r = leer(forma, { renglones: [{ cantidad: "1" }, { cantidad: 2 }] });
    expect(r).toStrictEqual({
      ok: false,
      error: { codigo: "FISCAL_DATOS_INVALIDOS", campo: "renglon2.cantidad" },
    });
  });

  it("dado un elemento mal en una lista que NO es de renglones, cuando se lee, entonces el número de posición no entra al campo ni pisa el nombre", () => {
    const r = leer(z.object({ medios: z.array(z.string()) }), { medios: ["a", 2] });
    expect(r).toStrictEqual({
      ok: false,
      error: { codigo: "FISCAL_DATOS_INVALIDOS", campo: "medios" },
    });
  });

  it("dado un pedido que no es ni un objeto, cuando se lee, entonces el error no trae campo (ni siquiera una clave vacía)", () => {
    const r = leer(z.object({ a: z.string() }), 5);
    expect(r).toStrictEqual({ ok: false, error: { codigo: "FISCAL_DATOS_INVALIDOS" } });
    expect("campo" in (r.ok ? {} : r.error)).toBe(false);
  });

  it("dado un problema con una clave que no es texto ni número, cuando se lee, entonces esa clave no entra al nombre del campo", () => {
    const simbolo = Symbol("s");
    const forma = z.custom<unknown>(() => false);
    const r = leer(z.object({ a: z.record(z.symbol(), forma) }), { a: { [simbolo]: 1 } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.campo === undefined || !r.error.campo.includes("Symbol")).toBe(true);
  });
});

describe("convertir", () => {
  it("dado una conversión que sale bien, cuando se convierte, entonces devuelve el valor", () => {
    expect(convertir("monto", () => 3)).toEqual({ ok: true, valor: 3 });
  });

  it("dado un valor que la primitiva rechaza, cuando se convierte, entonces el error es el de ESE campo", () => {
    const r = convertir("monto", () => {
      throw new ErrorDeValor("FORMATO_INVALIDO", "mal");
    });
    expect(r).toStrictEqual({
      ok: false,
      error: { codigo: "FISCAL_DATOS_INVALIDOS", campo: "monto" },
    });
  });

  it("dado un fallo que NO es de la primitiva, cuando se convierte, entonces no se disfraza de dato inválido: se relanza", () => {
    expect(() =>
      convertir("monto", () => {
        throw new Error("se cayó");
      }),
    ).toThrow("se cayó");
  });
});

describe("aFecha", () => {
  it("dado una fecha válida, cuando se lee, entonces la devuelve; dada una inválida, el error es de ESE campo", () => {
    expect(aFecha("desde", "2026-12-01")).toEqual({ ok: true, valor: "2026-12-01" });
    expect(aFecha("desde", "2026-02-30")).toStrictEqual({
      ok: false,
      error: { codigo: "FISCAL_DATOS_INVALIDOS", campo: "desde" },
    });
  });
});

describe("formas de campo compartidas por las fronteras", () => {
  const ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";

  it("dado un identificador, cuando se valida, entonces solo pasa un UUID completo en minúsculas", () => {
    expect(identificador.safeParse(ID).success).toBe(true);
    for (const malo of [`x${ID}`, `${ID}x`, ID.toUpperCase(), ID.replaceAll("-", ""), ""]) {
      expect(identificador.safeParse(malo).success).toBe(false);
    }
  });

  it("dado un decimal o un texto, cuando se valida, entonces respeta su cota de largo exacta", () => {
    expect(decimal.safeParse("1".repeat(40)).success).toBe(true);
    expect(decimal.safeParse("1".repeat(41)).success).toBe(false);
    expect(texto.safeParse("a".repeat(1000)).success).toBe(true);
    expect(texto.safeParse("a".repeat(1001)).success).toBe(false);
  });

  it("dado un entero como número o como dígitos, cuando se valida, entonces devuelve el número", () => {
    expect(entero.parse(0)).toBe(0);
    expect(entero.parse("12")).toBe(12);
    expect(entero.parse("0000000012")).toBe(12);
    expect(entero.parse(2_147_483_647)).toBe(2_147_483_647);
  });

  it("dado algo que no es un entero no negativo dentro del rango, cuando se valida, entonces se rechaza", () => {
    for (const malo of [
      -1,
      3.5,
      2_147_483_648,
      "3.5",
      "1e3",
      "-1",
      " 1",
      "1 ",
      "00000000012",
      "",
    ]) {
      expect(entero.safeParse(malo).success).toBe(false);
    }
  });
});
