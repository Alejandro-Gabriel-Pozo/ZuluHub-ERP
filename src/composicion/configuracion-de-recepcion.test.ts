import { leerEmpresaDeRecepcion } from "./configuracion-de-recepcion";
import { describe, expect, it } from "vitest";
import {
  leerConfiguracionDeRecepcion,
  leerServidorDeAutenticacion,
  nombreDeServidorValido,
  PEDERNAL_DOMINIO_DE_RESPUESTAS,
  PEDERNAL_RESEND_WEBHOOK_SECRET,
  PEDERNAL_SERVIDOR_DE_AUTENTICACION,
} from "./configuracion-de-recepcion";

const BUENA = {
  [PEDERNAL_RESEND_WEBHOOK_SECRET]: "secreto-de-prueba",
  [PEDERNAL_DOMINIO_DE_RESPUESTAS]: "Respuestas.Ejemplo.Test",
  PEDERNAL_RESEND_API_KEY: "clave-de-prueba",
};
const mensajeDe = (entorno: Record<string, string | undefined>): string => {
  try {
    leerConfiguracionDeRecepcion(entorno);
  } catch (error) {
    return error instanceof Error ? error.message : "";
  }
  return "";
};

describe("la configuración de la recepción de correo", () => {
  it("los nombres de las variables son exactamente los que carga el dueño", () => {
    expect(PEDERNAL_RESEND_WEBHOOK_SECRET).toBe("PEDERNAL_RESEND_WEBHOOK_SECRET");
    expect(PEDERNAL_DOMINIO_DE_RESPUESTAS).toBe("PEDERNAL_DOMINIO_DE_RESPUESTAS");
    expect(PEDERNAL_SERVIDOR_DE_AUTENTICACION).toBe("PEDERNAL_SERVIDOR_DE_AUTENTICACION");
  });
  it("el mensaje junta cada problema con «; » y un dominio en blanco es «falta», no «inválida»", () => {
    expect(mensajeDe({})).toBe(
      "configuración de recepción de correo incompleta: PEDERNAL_RESEND_WEBHOOK_SECRET falta; PEDERNAL_DOMINIO_DE_RESPUESTAS falta; PEDERNAL_RESEND_API_KEY falta",
    );
    const enBlanco = mensajeDe({ ...BUENA, PEDERNAL_DOMINIO_DE_RESPUESTAS: "   " });
    expect(enBlanco).toContain("PEDERNAL_DOMINIO_DE_RESPUESTAS falta");
    expect(enBlanco).not.toContain("inválida");
  });
  it("lee las tres variables y deja el dominio en minúsculas", () => {
    expect(leerConfiguracionDeRecepcion(BUENA)).toEqual({
      secretoDelWebhook: "secreto-de-prueba",
      dominioDeRespuestas: "respuestas.ejemplo.test",
      claveDeApi: "clave-de-prueba",
    });
  });
  it("falla cerrado y nombra cada variable que falta, sin repetir ningún valor", () => {
    const mensaje = mensajeDe({});
    expect(mensaje).toContain(`${PEDERNAL_RESEND_WEBHOOK_SECRET} falta`);
    expect(mensaje).toContain(`${PEDERNAL_DOMINIO_DE_RESPUESTAS} falta`);
    expect(mensaje).toContain("PEDERNAL_RESEND_API_KEY falta");
  });
  it("rechaza un secreto con espacios, un dominio que no es un dominio y nunca repite el valor", () => {
    const conEspacio = mensajeDe({ ...BUENA, [PEDERNAL_RESEND_WEBHOOK_SECRET]: "uno dos" });
    expect(conEspacio).toContain("no puede tener espacios");
    expect(conEspacio).not.toContain("uno dos");
    for (const dominio of [
      "sinpunto",
      "a b.test",
      "https://x.test",
      "x.test/ruta",
      "-a.test",
      "a-.test",
      "a..test",
      "x@y.test",
    ]) {
      const mensaje = mensajeDe({ ...BUENA, [PEDERNAL_DOMINIO_DE_RESPUESTAS]: dominio });
      expect(mensaje, dominio).toContain(`${PEDERNAL_DOMINIO_DE_RESPUESTAS} inválida`);
      expect(mensaje).not.toContain(dominio);
    }
  });
  it("un valor en blanco cuenta como faltante", () => {
    expect(mensajeDe({ ...BUENA, [PEDERNAL_RESEND_WEBHOOK_SECRET]: "   " })).toContain("falta");
    expect(mensajeDe({ ...BUENA, PEDERNAL_RESEND_API_KEY: "  " })).toContain(
      "PEDERNAL_RESEND_API_KEY falta",
    );
  });
});

describe("el nombre de un servidor", () => {
  it("acepta etiquetas de letras, dígitos y guiones separadas por puntos, en minúsculas", () => {
    expect(nombreDeServidorValido(" Inbound-SMTP.us-east-1.Ejemplo.test ", 1)).toBe(
      "inbound-smtp.us-east-1.ejemplo.test",
    );
    expect(nombreDeServidorValido("receptor", 1)).toBe("receptor");
    expect(nombreDeServidorValido("receptor", 2)).toBeNull();
    expect(nombreDeServidorValido("a.b", 2)).toBe("a.b");
  });
  it("rechaza lo vacío, lo largo y los caracteres que no son de un nombre", () => {
    for (const texto of [
      "",
      " ",
      "a b",
      "a_b.test",
      "a.b.",
      ".a.b",
      "a..b",
      "-a.b",
      "a-.b",
      "a/b",
      "á.test",
      "a.b;c",
      "(x).test",
    ]) {
      expect(nombreDeServidorValido(texto, 1), texto).toBeNull();
    }
    expect(nombreDeServidorValido("a".repeat(63), 1)).toBe("a".repeat(63));
    expect(nombreDeServidorValido("a".repeat(64), 1)).toBeNull();
    const largo = `${"a".repeat(60)}.`.repeat(5).concat("com");
    expect(largo.length).toBeGreaterThan(253);
    expect(nombreDeServidorValido(largo, 1)).toBeNull();
    const justo = [63, 63, 63, 61].map((n) => "a".repeat(n)).join(".");
    expect(justo).toHaveLength(253);
    expect(nombreDeServidorValido(justo, 1)).toBe(justo);
    expect(nombreDeServidorValido(`${justo}a`, 1)).toBeNull();
  });
  it("el servidor de autenticación es opcional: falta o no sirve es null, nunca lanza", () => {
    expect(leerServidorDeAutenticacion({})).toBeNull();
    expect(
      leerServidorDeAutenticacion({ [PEDERNAL_SERVIDOR_DE_AUTENTICACION]: "no es un servidor" }),
    ).toBeNull();
    expect(
      leerServidorDeAutenticacion({
        [PEDERNAL_SERVIDOR_DE_AUTENTICACION]: " Receptor.Ejemplo.Test ",
      }),
    ).toBe("receptor.ejemplo.test");
  });
});

describe("la empresa de recepción (opcional)", () => {
  it("sin declararla o mal escrita es null (lo sin pedido se descarta); un UUID sale en minúsculas", () => {
    for (const valor of [undefined, "", "hotel", "0190a000-0000-7000-8000-00000000000"]) {
      expect(leerEmpresaDeRecepcion({ PEDERNAL_EMPRESA_DE_RECEPCION: valor })).toBeNull();
    }
    expect(
      leerEmpresaDeRecepcion({
        PEDERNAL_EMPRESA_DE_RECEPCION: " 0190A000-0000-7000-8000-000000000001 ",
      }),
    ).toBe("0190a000-0000-7000-8000-000000000001");
  });
});
