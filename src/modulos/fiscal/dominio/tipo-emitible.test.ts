import { describe, expect, it } from "vitest";
import { TIPOS_DE_COMPROBANTE_T } from "../../../primitivas/comprobante-fiscal/tipos-de-factura-t";
import { TIPOS_DE_COMPROBANTE } from "./comprobante-emitido";
import { tipoEmitibleAhora } from "./tipo-emitible";

describe("tipoEmitibleAhora: los nueve de WSFE se emiten; la Factura T y sus notas fallan cerrado con nombre", () => {
  it.each([...TIPOS_DE_COMPROBANTE])("%s se emite", (tipo) => {
    expect(tipoEmitibleAhora(tipo)).toEqual({ ok: true, valor: tipo });
  });

  it.each([...TIPOS_DE_COMPROBANTE_T])(
    "%s no se puede emitir todavía (TIPO_T_NO_EMITIBLE_AUN)",
    (tipo) => {
      expect(tipoEmitibleAhora(tipo)).toEqual({
        ok: false,
        error: { codigo: "TIPO_T_NO_EMITIBLE_AUN" },
      });
    },
  );

  it.each([
    "",
    "FACTURA_Z",
    "factura_t",
    "TIQUE",
    "TIQUE_FACTURA_A",
    "NOTA_DE_DEBITO_T",
    " FACTURA_T",
  ])("«%s» no es un tipo: cierra por defecto", (texto) => {
    expect(tipoEmitibleAhora(texto)).toEqual({
      ok: false,
      error: { codigo: "TIPO_DE_COMPROBANTE_DESCONOCIDO" },
    });
  });
});
