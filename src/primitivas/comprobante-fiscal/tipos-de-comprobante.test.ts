import { describe, expect, it } from "vitest";
import {
  ALICUOTAS_DE_COMPROBANTE,
  FICHA_DE_TIPO_DE_COMPROBANTE,
  NUMERO_DE_COMPROBANTE_MAXIMO,
  NUMERO_DE_COMPROBANTE_MINIMO,
  PUNTO_DE_VENTA_MAXIMO,
  PUNTO_DE_VENTA_MINIMO,
  TIPOS_DE_COMPROBANTE_FISCAL,
  claseDeTipoDeComprobante,
  discriminaIva,
  esAlicuotaDeComprobante,
  esNumeroDeComprobanteValido,
  esPuntoDeVentaValido,
  esTipoDeComprobanteFiscal,
} from "./tipos-de-comprobante";

/**
 * Los tipos de comprobante fiscal, sus códigos de ARCA, las alícuotas y los límites del punto de venta y del número (CVC-0a): lo que antes estaba copiado en Compras y en fiscal. Los valores se escriben a mano para que un cambio (un código, una
 * alícuota, un límite) lo vea esta prueba y no solo la que compara contra `fiscal` (`test/arquitectura/compras-fuente-unica.test.ts`).
 */
describe("los tipos de comprobante", () => {
  it("son los nueve, en el orden de siempre", () => {
    expect([...TIPOS_DE_COMPROBANTE_FISCAL]).toEqual([
      "FACTURA_A",
      "FACTURA_B",
      "FACTURA_C",
      "NOTA_DEBITO_A",
      "NOTA_DEBITO_B",
      "NOTA_DEBITO_C",
      "NOTA_CREDITO_A",
      "NOTA_CREDITO_B",
      "NOTA_CREDITO_C",
    ]);
  });

  it.each([
    ["FACTURA_A", "A", "FACTURA", 1],
    ["NOTA_DEBITO_A", "A", "NOTA_DE_DEBITO", 2],
    ["NOTA_CREDITO_A", "A", "NOTA_DE_CREDITO", 3],
    ["FACTURA_B", "B", "FACTURA", 6],
    ["NOTA_DEBITO_B", "B", "NOTA_DE_DEBITO", 7],
    ["NOTA_CREDITO_B", "B", "NOTA_DE_CREDITO", 8],
    ["FACTURA_C", "C", "FACTURA", 11],
    ["NOTA_DEBITO_C", "C", "NOTA_DE_DEBITO", 12],
    ["NOTA_CREDITO_C", "C", "NOTA_DE_CREDITO", 13],
  ] as const)("%s: letra %s, clase %s y código de ARCA %i", (tipo, letra, clase, codigo) => {
    expect(FICHA_DE_TIPO_DE_COMPROBANTE[tipo]).toEqual({ letra, clase, codigo });
    expect(claseDeTipoDeComprobante(tipo)).toBe(clase);
  });

  it("cada tipo tiene su ficha y la letra es la última de su nombre", () => {
    expect(Object.keys(FICHA_DE_TIPO_DE_COMPROBANTE).sort()).toEqual(
      [...TIPOS_DE_COMPROBANTE_FISCAL].sort(),
    );
    for (const tipo of TIPOS_DE_COMPROBANTE_FISCAL) {
      expect(FICHA_DE_TIPO_DE_COMPROBANTE[tipo].letra).toBe(tipo.slice(-1));
    }
  });

  it("los códigos de ARCA no se repiten", () => {
    const codigos = TIPOS_DE_COMPROBANTE_FISCAL.map((t) => FICHA_DE_TIPO_DE_COMPROBANTE[t].codigo);
    expect(new Set(codigos).size).toBe(9);
  });

  it("solo las A discriminan IVA", () => {
    for (const tipo of TIPOS_DE_COMPROBANTE_FISCAL) {
      expect(discriminaIva(tipo), tipo).toBe(tipo.endsWith("_A"));
    }
  });

  it("reconoce un tipo y rechaza lo que no es uno (otra letra, minúsculas, vacío, un nombre de otra lista)", () => {
    for (const tipo of TIPOS_DE_COMPROBANTE_FISCAL)
      expect(esTipoDeComprobanteFiscal(tipo)).toBe(true);
    for (const malo of [
      "FACTURA_D",
      "factura_a",
      "",
      "FACTURA",
      "NOTA_DE_DEBITO_A",
      "constructor",
    ]) {
      expect(esTipoDeComprobanteFiscal(malo), malo).toBe(false);
    }
  });
});

describe("las alícuotas", () => {
  it("son las ocho, en el orden de las pantallas y del libro", () => {
    expect([...ALICUOTAS_DE_COMPROBANTE]).toEqual([
      "0",
      "2.5",
      "5",
      "10.5",
      "21",
      "27",
      "EXENTO",
      "NO_GRAVADO",
    ]);
  });

  it("reconoce cada una y rechaza lo demás (con coma, con porcentaje, vacía, otra alícuota)", () => {
    for (const a of ALICUOTAS_DE_COMPROBANTE) expect(esAlicuotaDeComprobante(a)).toBe(true);
    for (const mala of ["10,5", "21%", "", "13", "exento", "constructor"]) {
      expect(esAlicuotaDeComprobante(mala), mala).toBe(false);
    }
  });
});

describe("los límites del punto de venta y del número", () => {
  it("son los de ARCA: 1 a 99998 y 1 a 99999999", () => {
    expect([PUNTO_DE_VENTA_MINIMO, PUNTO_DE_VENTA_MAXIMO]).toEqual([1, 99998]);
    expect([NUMERO_DE_COMPROBANTE_MINIMO, NUMERO_DE_COMPROBANTE_MAXIMO]).toEqual([1, 99999999]);
  });

  it.each([
    [0, false],
    [1, true],
    [5, true],
    [99998, true],
    [99999, false],
    [1.5, false],
    [-1, false],
    [Number.NaN, false],
    [Number.POSITIVE_INFINITY, false],
  ])("punto de venta %s: %s", (n, valido) => {
    expect(esPuntoDeVentaValido(n)).toBe(valido);
  });

  it.each([
    [0, false],
    [1, true],
    [12345, true],
    [99999999, true],
    [100000000, false],
    [2.5, false],
    [-7, false],
    [Number.NaN, false],
    [Number.POSITIVE_INFINITY, false],
  ])("número %s: %s", (n, valido) => {
    expect(esNumeroDeComprobanteValido(n)).toBe(valido);
  });
});
