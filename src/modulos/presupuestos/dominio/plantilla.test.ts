import { describe, expect, it } from "vitest";
import { TOPE_DE_BYTES_DE_LA_FIRMA, tipoDeImagenDe } from "./imagen-de-plantilla";
import { datosDePlantillaDesdeEntrada, type EntradaDeDatosDePlantilla } from "./plantilla";

// Todos los datos son INVENTADOS.
const entrada = (cambios: Partial<EntradaDeDatosDePlantilla> = {}): EntradaDeDatosDePlantilla => ({
  banco: " Banco de  Prueba ",
  tipoDeCuenta: "Cuenta corriente",
  cbu: "0000123200000000456780",
  alias: "prueba.alias",
  firmante: "Persona de Prueba",
  cargo: "Gerencia",
  titular: " Hotel de  Prueba SA ",
  ...cambios,
});

describe("los datos de la plantilla", () => {
  it("quedan en su forma canónica", () => {
    expect(datosDePlantillaDesdeEntrada(entrada())).toEqual({
      ok: true,
      valor: {
        banco: "Banco de Prueba",
        tipoDeCuenta: "Cuenta corriente",
        cbu: "0000123200000000456780",
        alias: "prueba.alias",
        firmante: "Persona de Prueba",
        cargo: "Gerencia",
        titular: "Hotel de Prueba SA",
      },
    });
  });

  it("lo optativo vacío o en blanco es «no hay»", () => {
    const r = datosDePlantillaDesdeEntrada(
      entrada({ banco: "", tipoDeCuenta: " ", cbu: "", alias: "", titular: "  " }),
    );
    expect(r.ok && r.valor).toMatchObject({
      banco: null,
      tipoDeCuenta: null,
      cbu: null,
      alias: null,
      titular: null,
    });
  });

  it.each<[string, Partial<EntradaDeDatosDePlantilla>]>([
    ["sin firmante", { firmante: "" }],
    ["sin cargo", { cargo: "" }],
    ["CBU mal", { cbu: "0000123200000000456781" }],
    ["alias mal", { alias: "corto" }],
    ["banco con marcas", { banco: "<b>" }],
    ["titular con marcas", { titular: "<b>Hotel</b>" }],
    ["titular sin letras", { titular: "30-12345678-1" }],
    ["titular largo", { titular: "a".repeat(201) }],
    ["firmante largo", { firmante: "a".repeat(101) }],
    ["tipo de cuenta largo", { tipoDeCuenta: "a".repeat(61) }],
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
    expect(tipoDeImagenDe(conInicio(png, 20))).toEqual({ ok: true, valor: "image/png" });
    expect(tipoDeImagenDe(conInicio([0xff, 0xd8, 0xff, 0xe0], 20))).toEqual({
      ok: true,
      valor: "image/jpeg",
    });
  });

  it("el tope es exacto", () => {
    expect(tipoDeImagenDe(conInicio(png, TOPE_DE_BYTES_DE_LA_FIRMA)).ok).toBe(true);
    expect(tipoDeImagenDe(conInicio(png, TOPE_DE_BYTES_DE_LA_FIRMA + 1)).ok).toBe(false);
  });

  it.each([
    ["vacío", new Uint8Array()],
    ["firma PNG cortada", conInicio(png, 7)],
    ["un PDF", new TextEncoder().encode("%PDF-1.7")],
    ["un GIF", new TextEncoder().encode("GIF89a....")],
    ["un SVG", new TextEncoder().encode("<svg xmlns='x'/>")],
  ])("rechaza %s", (_caso, bytes) => {
    expect(tipoDeImagenDe(bytes)).toEqual({ ok: false, error: "IMAGEN_INVALIDA" });
  });
});
