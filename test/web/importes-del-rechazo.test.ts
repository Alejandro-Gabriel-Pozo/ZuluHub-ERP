import { describe, expect, it } from "vitest";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";
import { conImportesDeLaPantalla } from "../../apps/web/ui/patrones/importes-del-rechazo";

/**
 * Los parámetros de un rechazo: solo los que son plata se escriben como importe. Previene: «…el permiso «$ Devolver dinero de un cobro».».
 */
describe("los importes de un rechazo", () => {
  it("da formato a la plata y deja el nombre de un permiso como está", () => {
    const rechazo = {
      ...errorDeCodigo("SIN_PERMISO"),
      parametros: {
        permiso: "Devolver dinero de un cobro",
        numero: "12",
        importe: "1500.00",
        saldo: "-20.00",
      },
    };
    const { parametros } = conImportesDeLaPantalla(rechazo);
    expect(parametros?.["permiso"]).toBe("Devolver dinero de un cobro");
    expect(parametros?.["numero"]).toBe("12");
    expect(parametros?.["importe"]?.replace(/\s/g, " ")).toBe("$ 1.500,00");
    expect(parametros?.["saldo"]).toContain("20,00");
    expect(parametros?.["saldo"]).toContain("$");
  });
});
