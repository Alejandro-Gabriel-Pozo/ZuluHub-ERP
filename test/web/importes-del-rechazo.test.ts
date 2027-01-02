import { describe, expect, it } from "vitest";
import { CODIGOS_PUBLICOS, errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";
import {
  conImportesDeLaPantalla,
  SON_IMPORTES,
} from "../../apps/web/ui/patrones/importes-del-rechazo";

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

  it("cada marcador de un texto de rechazo está clasificado como plata o como otra cosa", () => {
    const otraCosa = new Set([
      "fecha",
      "lugar",
      "numero",
      "plato",
      "permiso",
      "cantidadDeStock",
      "desde",
      "hasta",
      "letras",
      "maximoDeLetras",
    ]);
    const sinClasificar = Object.values(CODIGOS_PUBLICOS).flatMap((d) => {
      const texto = (CATALOGO_DE_TEXTOS as Record<string, { porDefecto: string } | undefined>)[
        d.clave
      ];
      return [...(texto?.porDefecto.matchAll(/\{([a-zA-Z_]+)\}/g) ?? [])]
        .map((m) => m[1] as string)
        .filter((m) => !SON_IMPORTES.has(m) && !otraCosa.has(m))
        .map((m) => `${d.clave}: {${m}}`);
    });
    expect(sinClasificar).toEqual([]);
  });
});
