import { describe, expect, it } from "vitest";
import { CODIGO_DE_TIPO_DE_DOCUMENTO } from "../../src/modulos/fiscal/dominio/codigos-de-arca";
import { codigoDeDocumentoDeArca } from "../../src/modulos/venta_sin_emision/dominio/importacion/tipos-y-documentos";

/**
 * La tabla de tipos de documento del importador de ARCA (CVC-7a) es una COPIA de la de Fiscal (`CODIGO_DE_TIPO_DE_DOCUMENTO`): un módulo no entra al dominio de otro, así que la copia vive en el importador y ESTA prueba falla si
 * difieren (mismo recurso que `compras-fuente-unica.test.ts`). Previene: un código de documento que Fiscal reconoce y el importador manda a «Con problemas» (o al revés). El texto del Excel de cada tipo es el nombre de Fiscal
 * («SIN_IDENTIFICAR» se lee «Sin identificar»).
 */
describe("importación de ARCA: los tipos de documento son los de Fiscal", () => {
  it("cada código de Fiscal lo reconoce el importador, en el CSV (código) y en el Excel (texto)", () => {
    for (const [nombre, codigo] of Object.entries(CODIGO_DE_TIPO_DE_DOCUMENTO)) {
      expect(codigoDeDocumentoDeArca(String(codigo), "CSV"), nombre).toBe(codigo);
      expect(codigoDeDocumentoDeArca(nombre.replaceAll("_", " "), "EXCEL"), nombre).toBe(codigo);
    }
  });

  it("y no reconoce ninguno que Fiscal no tenga", () => {
    const deFiscal = new Set<number>(Object.values(CODIGO_DE_TIPO_DE_DOCUMENTO));
    for (let codigo = 0; codigo <= 999; codigo += 1) {
      expect(codigoDeDocumentoDeArca(String(codigo), "CSV") !== null, String(codigo)).toBe(
        deFiscal.has(codigo),
      );
    }
  });
});
