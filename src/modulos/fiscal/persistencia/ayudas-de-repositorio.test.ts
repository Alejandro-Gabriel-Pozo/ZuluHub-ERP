import { describe, expect, it } from "vitest";
import { TIPOS_DE_COMPROBANTE_T } from "../../../primitivas/comprobante-fiscal/tipos-de-factura-t";
import { TIPOS_DE_COMPROBANTE } from "../dominio/comprobante-emitido";
import { tipoDeComprobanteDeLaBase } from "./ayudas-de-repositorio";

describe("tipoDeComprobanteDeLaBase: una fila de la Factura T no se lee como A, B ni C", () => {
  it.each([...TIPOS_DE_COMPROBANTE])("%s se lee", (tipo) => {
    expect(tipoDeComprobanteDeLaBase(tipo)).toBe(tipo);
  });

  it.each([...TIPOS_DE_COMPROBANTE_T])(
    "%s falla cerrado con el nombre TIPO_T_NO_EMITIBLE_AUN",
    (tipo) => {
      expect(() => tipoDeComprobanteDeLaBase(tipo)).toThrow(RangeError);
      expect(() => tipoDeComprobanteDeLaBase(tipo)).toThrow(/TIPO_T_NO_EMITIBLE_AUN/);
    },
  );

  it("un tipo que no existe también falla, con su propio nombre", () => {
    expect(() => tipoDeComprobanteDeLaBase("FACTURA_Z")).toThrow(/TIPO_DE_COMPROBANTE_DESCONOCIDO/);
  });
});
