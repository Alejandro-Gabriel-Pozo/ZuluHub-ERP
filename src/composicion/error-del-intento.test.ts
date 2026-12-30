import { describe, expect, it } from "vitest";
import { errorDelIntento } from "./error-del-intento";

describe("errorDelIntento", () => {
  it.each([
    ["emisión: SERVICIO_NO_DISPONIBLE", "FISCAL_ARCA_NO_DISPONIBLE"],
    ["NO_ENVIADO: el pedido no salió", "FISCAL_ARCA_NO_DISPONIBLE"],
    ["emisión: SIN_CREDENCIAL", "FISCAL_ARCA_CERTIFICADO_NO_SIRVE"],
    ["emisión: AUTORIZACION_DEL_SERVICIO_FALTANTE", "FISCAL_ARCA_SERVICIO_NO_AUTORIZADO"],
  ])("la causa «%s» sale con su texto", (causa, codigo) => {
    expect(errorDelIntento(causa)?.codigo).toBe(codigo);
  });

  it("sin causa o sin texto propio no afirma nada", () => {
    for (const causa of [null, "SERIE_OCUPADA", "persistencia: Check", "emisión: OTRO_CODIGO"]) {
      expect(errorDelIntento(causa)).toBeNull();
    }
  });
});
