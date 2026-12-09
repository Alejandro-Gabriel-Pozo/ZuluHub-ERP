import { describe, expect, it } from "vitest";
import { codigoDeDocumentoDeArca, tipoDeArca } from "./tipos-y-documentos";

describe("el tipo de comprobante de ARCA", () => {
  it.each([
    ["1", "CSV", "FACTURA_A"],
    ["3", "CSV", "NOTA_CREDITO_A"],
    ["6", "CSV", "FACTURA_B"],
    ["7", "CSV", "NOTA_DEBITO_B"],
    ["8", "CSV", "NOTA_CREDITO_B"],
    ["81", "CSV", "TIQUE_FACTURA_A"],
    ["83", "CSV", "TIQUE"],
    ["195", "CSV", "FACTURA_T"],
    ["1 - Factura A", "EXCEL", "FACTURA_A"],
    ["6 - Factura B", "EXCEL", "FACTURA_B"],
    ["83 - Tique", "EXCEL", "TIQUE"],
    ["195 - Factura T", "EXCEL", "FACTURA_T"],
  ] as const)("%s (%s) es %s", (texto, formato, tipo) => {
    expect(tipoDeArca(texto, formato)).toBe(tipo);
  });

  it.each([
    ["82", "CSV"], // tique factura B: no soportado
    ["196", "CSV"], // nota de débito T
    ["197", "CSV"],
    ["0", "CSV"],
    ["201", "CSV"],
    ["abc", "CSV"],
    ["", "CSV"],
    ["6 - Factura B", "CSV"], // el CSV trae solo el código
    ["6", "EXCEL"], // el Excel trae código y nombre
    ["6 -", "EXCEL"],
    ["Factura B", "EXCEL"],
    ["82 - Tique Factura B", "EXCEL"],
    ["196 - Nota de Débito T", "EXCEL"],
  ] as const)("«%s» (%s) no se soporta", (texto, formato) => {
    expect(tipoDeArca(texto, formato)).toBeNull();
  });
});

describe("el tipo de documento del receptor", () => {
  it("el Excel trae el texto, con o sin mayúsculas y acentos; el CSV el código", () => {
    expect(codigoDeDocumentoDeArca("DNI", "EXCEL")).toBe(96);
    expect(codigoDeDocumentoDeArca("dni", "EXCEL")).toBe(96);
    expect(codigoDeDocumentoDeArca("Pasaporte", "EXCEL")).toBe(94);
    expect(codigoDeDocumentoDeArca("  Sin   identificar ", "EXCEL")).toBe(99);
    expect(codigoDeDocumentoDeArca("96", "CSV")).toBe(96);
  });

  it.each([
    ["DNI", "CSV"],
    ["96", "EXCEL"],
    ["95", "CSV"],
    ["0", "CSV"],
    ["Libreta Cívica", "EXCEL"],
    ["", "EXCEL"],
    ["1000", "CSV"],
  ] as const)("«%s» (%s) no está en la tabla: no se adivina", (texto, formato) => {
    expect(codigoDeDocumentoDeArca(texto, formato)).toBeNull();
  });
});
