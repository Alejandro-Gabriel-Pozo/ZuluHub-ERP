import { describe, expect, it } from "vitest";
import { autenticidadDeLaRespuesta } from "./autenticidad-de-respuesta";

const SERVIDOR = "receptor.ejemplo.test";
const cabecera = (...metodos: string[]): string => [SERVIDOR, ...metodos].join("; ");

describe("la autenticidad de una respuesta por correo", () => {
  it("es CONFIABLE solo con dmarc=pass del servidor esperado", () => {
    expect(
      autenticidadDeLaRespuesta(
        [cabecera("spf=pass smtp.mailfrom=a@b.test", "dmarc=pass header.from=b.test")],
        SERVIDOR,
      ),
    ).toBe("CONFIABLE");
  });
  it("ignora mayúsculas, espacios alrededor del = y un número de versión después del identificador", () => {
    expect(
      autenticidadDeLaRespuesta(
        [`  ${SERVIDOR.toUpperCase()} 1 ; DMARC = PASS header.from=b.test`],
        SERVIDOR,
      ),
    ).toBe("CONFIABLE");
  });
  it("fail, none y permerror son DUDOSA", () => {
    for (const resultado of ["fail", "none", "permerror"]) {
      expect(
        autenticidadDeLaRespuesta([cabecera(`dmarc=${resultado} header.from=b.test`)], SERVIDOR),
      ).toBe("DUDOSA");
    }
  });
  it("temperror, un resultado raro, uno vacío o sin dmarc quedan DESCONOCIDA (nunca CONFIABLE)", () => {
    for (const metodos of [
      ["dmarc=temperror"],
      ["dmarc=quizas"],
      ["dmarc="],
      ["dmarc"],
      ["spf=pass"],
      ["dmarcx=pass"],
    ]) {
      expect(autenticidadDeLaRespuesta([cabecera(...metodos)], SERVIDOR)).toBe("DESCONOCIDA");
    }
  });
  it("el servidor esperado se compara sin importar mayúsculas ni espacios, y un encabezado sin identificador no cuenta contra un servidor vacío", () => {
    expect(autenticidadDeLaRespuesta([cabecera("dmarc=pass")], ` ${SERVIDOR.toUpperCase()} `)).toBe(
      "CONFIABLE",
    );
    expect(autenticidadDeLaRespuesta(["; dmarc=pass"], "")).toBe("DESCONOCIDA");
    expect(autenticidadDeLaRespuesta(["; dmarc=pass"], "   ")).toBe("DESCONOCIDA");
  });
  it("un método que solo se parece a dmarc no cuenta ni lo confunde con el resultado", () => {
    expect(autenticidadDeLaRespuesta([cabecera("spfxx=pass")], SERVIDOR)).toBe("DESCONOCIDA");
    expect(autenticidadDeLaRespuesta([cabecera("dmarc=pass", "dmarcx=fail")], SERVIDOR)).toBe(
      "CONFIABLE",
    );
    expect(autenticidadDeLaRespuesta([cabecera("dmarc=pass", "dmarc x=fail")], SERVIDOR)).toBe(
      "CONFIABLE",
    );
  });
  it("el resultado son solo las letras a-z: pasarse de la z o quedarse antes de la a lo corta", () => {
    expect(autenticidadDeLaRespuesta([cabecera("dmarc=passz")], SERVIDOR)).toBe("DESCONOCIDA");
    expect(autenticidadDeLaRespuesta([cabecera("dmarc=pass{")], SERVIDOR)).toBe("CONFIABLE");
    expect(autenticidadDeLaRespuesta([cabecera("dmarc=pass`")], SERVIDOR)).toBe("CONFIABLE");
    expect(autenticidadDeLaRespuesta([cabecera("dmarc=fail{")], SERVIDOR)).toBe("DUDOSA");
  });
  it("sin servidor esperado configurado o sin encabezados no decide nada", () => {
    expect(autenticidadDeLaRespuesta([cabecera("dmarc=pass")], null)).toBe("DESCONOCIDA");
    expect(autenticidadDeLaRespuesta([cabecera("dmarc=pass")], "  ")).toBe("DESCONOCIDA");
    expect(autenticidadDeLaRespuesta([], SERVIDOR)).toBe("DESCONOCIDA");
  });
  it("un encabezado de otro servidor (el que escribe quien manda el correo) no cuenta", () => {
    expect(autenticidadDeLaRespuesta(["falso.test; dmarc=pass"], SERVIDOR)).toBe("DESCONOCIDA");
    expect(
      autenticidadDeLaRespuesta([`x${SERVIDOR}; dmarc=pass`, `${SERVIDOR}x; dmarc=pass`], SERVIDOR),
    ).toBe("DESCONOCIDA");
    // Un pass falso al lado de un fail verdadero: sigue DUDOSA.
    expect(
      autenticidadDeLaRespuesta(["falso.test; dmarc=pass", cabecera("dmarc=fail")], SERVIDOR),
    ).toBe("DUDOSA");
  });
  it("una contradicción (pass y fail del servidor esperado) es DUDOSA; pass con un resultado raro es DESCONOCIDA", () => {
    expect(autenticidadDeLaRespuesta([cabecera("dmarc=pass", "dmarc=fail")], SERVIDOR)).toBe(
      "DUDOSA",
    );
    expect(
      autenticidadDeLaRespuesta([cabecera("dmarc=pass"), cabecera("dmarc=fail")], SERVIDOR),
    ).toBe("DUDOSA");
    expect(autenticidadDeLaRespuesta([cabecera("dmarc=pass", "dmarc=quizas")], SERVIDOR)).toBe(
      "DESCONOCIDA",
    );
    expect(
      autenticidadDeLaRespuesta([cabecera("dmarc=pass"), cabecera("dmarc=pass")], SERVIDOR),
    ).toBe("CONFIABLE");
  });
  it("un comentario entre paréntesis no puede esconder un dmarc=pass ni un fail", () => {
    expect(autenticidadDeLaRespuesta([cabecera("spf=fail (x; dmarc=pass)")], SERVIDOR)).toBe(
      "DESCONOCIDA",
    );
    expect(
      autenticidadDeLaRespuesta(
        [cabecera("dmarc=pass (a (b) c; dmarc=fail) header.from=b.test")],
        SERVIDOR,
      ),
    ).toBe("CONFIABLE");
    expect(autenticidadDeLaRespuesta([cabecera("dmarc=fail (p=none)")], SERVIDOR)).toBe("DUDOSA");
    // Paréntesis sin cerrar: lo que sigue es comentario.
    expect(
      autenticidadDeLaRespuesta(
        [cabecera("dmarc=pass", "spf=pass (sin cerrar; dmarc=fail")],
        SERVIDOR,
      ),
    ).toBe("CONFIABLE");
    // Un paréntesis de cierre de más no abre nada.
    expect(autenticidadDeLaRespuesta([cabecera(") dmarc=pass")], SERVIDOR)).toBe("CONFIABLE");
  });
  it("acota lo de afuera: más de cinco encabezados o uno de más de 2000 caracteres no se interpreta", () => {
    const bueno = cabecera("dmarc=pass");
    expect(
      autenticidadDeLaRespuesta(
        Array.from({ length: 5 }, () => bueno),
        SERVIDOR,
      ),
    ).toBe("CONFIABLE");
    expect(
      autenticidadDeLaRespuesta(
        Array.from({ length: 6 }, () => bueno),
        SERVIDOR,
      ),
    ).toBe("DESCONOCIDA");
    const justo = `${bueno}; ${"x".repeat(2000 - bueno.length - 2)}`;
    expect(justo).toHaveLength(2000);
    expect(autenticidadDeLaRespuesta([justo], SERVIDOR)).toBe("CONFIABLE");
    expect(autenticidadDeLaRespuesta([`${justo}x`], SERVIDOR)).toBe("DESCONOCIDA");
  });
});
