import { describe, expect, it } from "vitest";
import { TOPE_DE_BYTES_DE_IMAGEN, tipoDeImagenDe } from "./imagen-de-plantilla";
import { datosDePlantillaDesdeEntrada, type EntradaDeDatosDePlantilla } from "./plantilla";

// Todos los datos son INVENTADOS.
const entrada = (cambios: Partial<EntradaDeDatosDePlantilla> = {}): EntradaDeDatosDePlantilla => ({
  razonSocial: " Hostería de  Prueba SRL ",
  cuit: "30-12345678-1",
  banco: "Banco de Prueba",
  tipoDeCuenta: "Cuenta corriente",
  cbu: "0000123200000000456780",
  alias: "prueba.alias",
  telefono: "0000 000000",
  correo: " Administracion@Ejemplo.TEST ",
  web: "ejemplo.test",
  direccion: "Calle Falsa 123",
  firmante: "Persona de Prueba",
  cargo: "Gerencia",
  ...cambios,
});

describe("los datos de la plantilla", () => {
  it("quedan en su forma canónica", () => {
    expect(datosDePlantillaDesdeEntrada(entrada())).toEqual({
      ok: true,
      valor: {
        razonSocial: "Hostería de Prueba SRL",
        cuit: "30123456781",
        banco: "Banco de Prueba",
        tipoDeCuenta: "Cuenta corriente",
        cbu: "0000123200000000456780",
        alias: "prueba.alias",
        telefono: "0000 000000",
        correo: "administracion@ejemplo.test",
        web: "ejemplo.test",
        direccion: "Calle Falsa 123",
        firmante: "Persona de Prueba",
        cargo: "Gerencia",
      },
    });
  });

  it("lo optativo vacío o en blanco es «no hay»", () => {
    const r = datosDePlantillaDesdeEntrada(
      entrada({
        banco: "",
        tipoDeCuenta: " ",
        cbu: "",
        alias: "",
        telefono: "",
        correo: "",
        web: "",
        direccion: "",
      }),
    );
    expect(r.ok && r.valor).toMatchObject({
      banco: null,
      tipoDeCuenta: null,
      cbu: null,
      alias: null,
      telefono: null,
      correo: null,
      web: null,
      direccion: null,
    });
  });

  it.each<[string, Partial<EntradaDeDatosDePlantilla>]>([
    ["sin razón social", { razonSocial: " " }],
    ["sin CUIT", { cuit: "" }],
    ["CUIT con verificador mal", { cuit: "30123456780" }],
    ["sin firmante", { firmante: "" }],
    ["sin cargo", { cargo: "" }],
    ["CBU mal", { cbu: "0000123200000000456781" }],
    ["alias mal", { alias: "corto" }],
    ["correo mal", { correo: "sin-arroba" }],
    ["web con esquema", { web: "javascript:alert(1)" }],
    ["banco con marcas", { banco: "<b>" }],
    ["firmante largo", { firmante: "a".repeat(101) }],
    ["tipo de cuenta largo", { tipoDeCuenta: "a".repeat(61) }],
    ["dirección larga", { direccion: "a".repeat(201) }],
    ["teléfono largo", { telefono: "1".repeat(41) }],
  ])("rechaza: %s", (_caso, cambios) => {
    expect(datosDePlantillaDesdeEntrada(entrada(cambios))).toEqual({
      ok: false,
      error: "TEXTO_INVALIDO",
    });
  });
});

describe("las imágenes", () => {
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const conInicio = (inicio: readonly number[], largo: number) => {
    const bytes = new Uint8Array(largo);
    bytes.set(inicio.slice(0, largo));
    return bytes;
  };

  it("el tipo sale de los bytes", () => {
    expect(tipoDeImagenDe(conInicio(png, 20), "FIRMA")).toEqual({ ok: true, valor: "image/png" });
    expect(tipoDeImagenDe(conInicio([0xff, 0xd8, 0xff, 0xe0], 20), "CABECERA")).toEqual({
      ok: true,
      valor: "image/jpeg",
    });
  });

  it.each(["CABECERA", "FIRMA"] as const)("el tope de %s es exacto", (clase) => {
    const tope = TOPE_DE_BYTES_DE_IMAGEN[clase];
    expect(tipoDeImagenDe(conInicio(png, tope), clase).ok).toBe(true);
    expect(tipoDeImagenDe(conInicio(png, tope + 1), clase).ok).toBe(false);
  });

  it.each([
    ["vacío", new Uint8Array()],
    ["firma PNG cortada", conInicio(png, 7)],
    ["un PDF", new TextEncoder().encode("%PDF-1.7")],
    ["un GIF", new TextEncoder().encode("GIF89a....")],
    ["un SVG", new TextEncoder().encode("<svg xmlns='x'/>")],
  ])("rechaza %s", (_caso, bytes) => {
    expect(tipoDeImagenDe(bytes, "FIRMA")).toEqual({ ok: false, error: "IMAGEN_INVALIDA" });
  });
});
