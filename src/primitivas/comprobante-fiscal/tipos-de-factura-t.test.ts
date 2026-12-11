import { describe, expect, it } from "vitest";
import {
  FICHA_DE_TIPO_DE_COMPROBANTE_T,
  TIPOS_DE_COMPROBANTE_T,
  esTipoDeComprobanteT,
} from "./tipos-de-factura-t";
import {
  FICHA_DE_TIPO_DE_COMPROBANTE,
  TIPOS_DE_COMPROBANTE_FISCAL,
  esTipoDeComprobanteFiscal,
} from "./tipos-de-comprobante";
import { FICHA_DE_TIPO_DE_VENTA_CARGADA, TIPOS_DE_VENTA_CARGADA } from "./tipos-de-venta-cargada";

describe("la ficha única de la Factura T (DEC-FIS-036)", () => {
  it("son tres, en este orden: factura, nota de débito y nota de crédito", () => {
    expect([...TIPOS_DE_COMPROBANTE_T]).toEqual(["FACTURA_T", "NOTA_DEBITO_T", "NOTA_CREDITO_T"]);
  });

  it("cada uno lleva la letra T, su clase y su código de ARCA (195, 196 y 197)", () => {
    expect(FICHA_DE_TIPO_DE_COMPROBANTE_T).toEqual({
      FACTURA_T: { letra: "T", clase: "FACTURA", codigo: 195 },
      NOTA_DEBITO_T: { letra: "T", clase: "NOTA_DE_DEBITO", codigo: 196 },
      NOTA_CREDITO_T: { letra: "T", clase: "NOTA_DE_CREDITO", codigo: 197 },
    });
    for (const tipo of TIPOS_DE_COMPROBANTE_T) expect(tipo.endsWith("_T")).toBe(true);
  });

  it("ninguno es de los nueve que comparten Fiscal y Compras, ni por nombre ni por código de ARCA", () => {
    const codigosDeLosNueve = TIPOS_DE_COMPROBANTE_FISCAL.map(
      (t) => FICHA_DE_TIPO_DE_COMPROBANTE[t].codigo,
    );
    for (const tipo of TIPOS_DE_COMPROBANTE_T) {
      expect(esTipoDeComprobanteFiscal(tipo), tipo).toBe(false);
      expect(codigosDeLosNueve).not.toContain(FICHA_DE_TIPO_DE_COMPROBANTE_T[tipo].codigo);
    }
    expect(TIPOS_DE_COMPROBANTE_FISCAL).toHaveLength(9);
  });

  it("esTipoDeComprobanteT cierra por defecto", () => {
    for (const tipo of TIPOS_DE_COMPROBANTE_T) expect(esTipoDeComprobanteT(tipo)).toBe(true);
    for (const otro of ["", "FACTURA_A", "factura_t", "TIQUE", "NOTA_DE_DEBITO_T", " FACTURA_T"]) {
      expect(esTipoDeComprobanteT(otro), otro).toBe(false);
    }
  });

  it("el importador de ventas cargadas lee la MISMA ficha para la factura T y sigue sin admitir las notas T (P-2 abierta)", () => {
    const { letra, clase, codigo } = FICHA_DE_TIPO_DE_COMPROBANTE_T.FACTURA_T;
    expect(FICHA_DE_TIPO_DE_VENTA_CARGADA.FACTURA_T).toEqual({
      letra,
      clase,
      codigo,
      cargaManual: false,
    });
    expect(TIPOS_DE_VENTA_CARGADA).toContain("FACTURA_T");
    expect(TIPOS_DE_VENTA_CARGADA).not.toContain("NOTA_DEBITO_T");
    expect(TIPOS_DE_VENTA_CARGADA).not.toContain("NOTA_CREDITO_T");
  });
});
