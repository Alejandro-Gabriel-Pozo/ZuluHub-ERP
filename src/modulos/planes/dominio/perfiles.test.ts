import { describe, expect, it } from "vitest";
import {
  decidirAsignacionDePerfiles,
  decidirPublicacionDePerfil,
  MAXIMO_DE_PERFILES_POR_EMPRESA,
  type AsignacionDePerfiles,
  type PublicacionDePerfil,
} from "./perfiles";

const MODULOS = new Set(["ventas", "salon"]);
const pedido: PublicacionDePerfil = {
  codigo: "barberia",
  nombre: "Barbería",
  modulos: ["ventas"],
  motivo: "alta",
  numeroEsperado: null,
};
const publicar = (
  cambios: Partial<PublicacionDePerfil>,
  actual: { numero: number } | null = null,
) => decidirPublicacionDePerfil({ ...pedido, ...cambios }, actual, MODULOS);

describe("publicar una versión de un perfil", () => {
  it("la primera es la 1 y la siguiente sigue a la que se vio", () => {
    expect(publicar({})).toEqual({
      ok: true,
      valor: { numero: 1, modulos: ["ventas"], motivo: "alta" },
    });
    expect(publicar({ numeroEsperado: 3 }, { numero: 3 })).toMatchObject({ valor: { numero: 4 } });
  });

  it("guarda los módulos sin repetir y ordenados, y el motivo recortado", () => {
    expect(publicar({ modulos: ["ventas", "salon", "ventas"], motivo: "  x  " })).toEqual({
      ok: true,
      valor: { numero: 1, modulos: ["salon", "ventas"], motivo: "x" },
    });
  });

  it.each([
    ["código con mayúscula", { codigo: "Barberia" }, "CODIGO_DE_PERFIL_INVALIDO"],
    ["código de una letra", { codigo: "b" }, "CODIGO_DE_PERFIL_INVALIDO"],
    ["código largo", { codigo: "a".repeat(41) }, "CODIGO_DE_PERFIL_INVALIDO"],
    ["código con texto adelante", { codigo: "1barberia" }, "CODIGO_DE_PERFIL_INVALIDO"],
    ["código con texto atrás", { codigo: "barberia!" }, "CODIGO_DE_PERFIL_INVALIDO"],
    ["nombre fuera de la lista", { nombre: "<b>" }, "NOMBRE_DE_PERFIL_INVALIDO"],
    ["motivo vacío", { motivo: "   " }, "MOTIVO_OBLIGATORIO"],
    [
      "módulo que no existe",
      { modulos: ["ventas", "cocheras"] },
      { codigo: "MODULO_DESCONOCIDO", modulo: "cocheras" },
    ],
    [
      "número que no había",
      { numeroEsperado: 1 },
      { codigo: "VERSION_DESACTUALIZADA", vigente: null },
    ],
  ] as const)("rechaza: %s", (_caso, cambios, error) => {
    expect(publicar(cambios)).toEqual({ ok: false, error });
  });

  it("con una versión publicada, quien no la vio no publica encima", () => {
    expect(publicar({ numeroEsperado: null }, { numero: 1 })).toEqual({
      ok: false,
      error: { codigo: "VERSION_DESACTUALIZADA", vigente: 1 },
    });
  });
});

const PUBLICADOS = new Set(["a1", "a2", "a3", "a4", "a5", "a6"]);
const asignar = (
  cambios: Partial<AsignacionDePerfiles>,
  actual: { numero: number } | null = null,
) =>
  decidirAsignacionDePerfiles(
    { perfiles: ["a1"], motivo: "alta", numeroEsperado: null, ...cambios },
    actual,
    PUBLICADOS,
  );

describe("asignar los perfiles de una empresa", () => {
  it("numera a continuación de la que se vio", () => {
    expect(asignar({})).toEqual({ ok: true, valor: { numero: 1, motivo: "alta" } });
    expect(asignar({ numeroEsperado: 2, motivo: " y " }, { numero: 2 })).toEqual({
      ok: true,
      valor: { numero: 3, motivo: "y" },
    });
  });

  it("acepta la lista vacía (sin perfil) y el máximo de perfiles", () => {
    expect(asignar({ perfiles: [] }).ok).toBe(true);
    expect(MAXIMO_DE_PERFILES_POR_EMPRESA).toBe(5);
    expect(asignar({ perfiles: ["a1", "a2", "a3", "a4", "a5"] }).ok).toBe(true);
  });

  it.each([
    ["motivo vacío", { motivo: " " }, "MOTIVO_OBLIGATORIO"],
    ["repetidos", { perfiles: ["a1", "a1"] }, "PERFILES_REPETIDOS"],
    ["demasiados", { perfiles: ["a1", "a2", "a3", "a4", "a5", "a6"] }, "DEMASIADOS_PERFILES"],
    ["uno que no existe", { perfiles: ["a1", "zz"] }, "PERFIL_NO_ENCONTRADO"],
    [
      "número que no había",
      { numeroEsperado: 1 },
      { codigo: "VERSION_DESACTUALIZADA", vigente: null },
    ],
  ] as const)("rechaza: %s", (_caso, cambios, error) => {
    expect(asignar(cambios)).toEqual({ ok: false, error });
  });
});
