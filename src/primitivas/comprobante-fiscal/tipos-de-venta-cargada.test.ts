import { describe, expect, it } from "vitest";
import {
  FICHA_DE_TIPO_DE_COMPROBANTE,
  TIPOS_DE_COMPROBANTE_FISCAL,
  esTipoDeComprobanteFiscal,
} from "./tipos-de-comprobante";
import {
  FICHA_DE_TIPO_DE_VENTA_CARGADA,
  TIPOS_ADICIONALES_DE_VENTA_CARGADA,
  TIPOS_DE_VENTA_CARGADA,
  esTipoDeCargaManual,
  esTipoDeVentaCargada,
} from "./tipos-de-venta-cargada";

/**
 * Los tipos de un comprobante de venta cargado (CVC-0a; DEC-CVC-030): los nueve de siempre y el tique factura A (81), el tique (83) y la factura T (195), con el código de ARCA de cada uno.
 * Previene: un tipo que se cuela en el facturador, un código de ARCA equivocado o que se pueda cargar a mano un tique.
 */
describe("los tipos de un comprobante de venta cargado", () => {
  it("son los nueve de siempre, en su orden, y después los tres adicionales", () => {
    expect([...TIPOS_DE_VENTA_CARGADA]).toEqual([
      ...TIPOS_DE_COMPROBANTE_FISCAL,
      "TIQUE_FACTURA_A",
      "TIQUE",
      "FACTURA_T",
    ]);
    expect([...TIPOS_ADICIONALES_DE_VENTA_CARGADA]).toEqual([
      "TIQUE_FACTURA_A",
      "TIQUE",
      "FACTURA_T",
    ]);
  });

  it.each([
    ["TIQUE_FACTURA_A", "A", "TIQUE", 81],
    ["TIQUE", null, "TIQUE", 83],
    ["FACTURA_T", "T", "FACTURA", 195],
  ] as const)(
    "%s: letra %s, clase %s y código de ARCA %i, no se carga a mano",
    (tipo, letra, clase, codigo) => {
      expect(FICHA_DE_TIPO_DE_VENTA_CARGADA[tipo]).toEqual({
        letra,
        clase,
        codigo,
        cargaManual: false,
      });
      expect(esTipoDeCargaManual(tipo)).toBe(false);
      expect(esTipoDeVentaCargada(tipo)).toBe(true);
    },
  );

  it("los nueve de siempre conservan su letra, clase y código, y SÍ se cargan a mano", () => {
    for (const tipo of TIPOS_DE_COMPROBANTE_FISCAL) {
      expect(FICHA_DE_TIPO_DE_VENTA_CARGADA[tipo]).toEqual({
        ...FICHA_DE_TIPO_DE_COMPROBANTE[tipo],
        cargaManual: true,
      });
      expect(esTipoDeCargaManual(tipo)).toBe(true);
    }
  });

  it("los tres adicionales NO son tipos de Fiscal ni de Compras (no emitibles por construcción)", () => {
    for (const tipo of TIPOS_ADICIONALES_DE_VENTA_CARGADA) {
      expect(esTipoDeComprobanteFiscal(tipo)).toBe(false);
    }
  });

  it("cada tipo tiene su ficha, los códigos de ARCA no se repiten y los 196 y 197 no entran", () => {
    expect(Object.keys(FICHA_DE_TIPO_DE_VENTA_CARGADA).sort()).toEqual(
      [...TIPOS_DE_VENTA_CARGADA].sort(),
    );
    const codigos = TIPOS_DE_VENTA_CARGADA.map((t) => FICHA_DE_TIPO_DE_VENTA_CARGADA[t].codigo);
    expect(new Set(codigos).size).toBe(codigos.length);
    expect(codigos).not.toContain(196);
    expect(codigos).not.toContain(197);
  });

  it("un texto que no es un tipo no es de carga manual ni de venta cargada", () => {
    for (const malo of ["", "FACTURA_X", "tique", "81", "constructor", "__proto__"]) {
      expect(esTipoDeVentaCargada(malo), malo).toBe(false);
      expect(esTipoDeCargaManual(malo), malo).toBe(false);
    }
  });
});
