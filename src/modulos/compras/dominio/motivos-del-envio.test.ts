import { describe, expect, it } from "vitest";
import { causaDelEnvio, MOTIVOS_DEL_ENVIO } from "./motivos-del-envio";

describe("la causa de una constancia de envío", () => {
  it("cada texto guardado se reconoce como su causa; los textos guardados no cambian", () => {
    expect(Object.values(MOTIVOS_DEL_ENVIO).map((motivo) => causaDelEnvio(motivo))).toEqual(
      Object.keys(MOTIVOS_DEL_ENVIO),
    );
    expect(MOTIVOS_DEL_ENVIO.PROVEEDOR_DE_CORREO).toBe("El proveedor de correo no pudo enviarlo");
  });

  it("sin motivo o con uno desconocido no hay causa", () => {
    expect(causaDelEnvio(null)).toBeNull();
    expect(causaDelEnvio("")).toBeNull();
    expect(causaDelEnvio("Otra cosa")).toBeNull();
    expect(causaDelEnvio("toString")).toBeNull();
  });
});
