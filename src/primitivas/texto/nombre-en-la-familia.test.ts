import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  claveDelNombreEnLaFamilia,
  LARGO_MAXIMO_DEL_NOMBRE_EN_LA_FAMILIA,
  nombreEnLaFamiliaDesdeTexto,
} from "./nombre-en-la-familia";

describe("nombre dentro de la familia", () => {
  it("acepta un nombre corto, recortando y colapsando espacios", () => {
    expect(nombreEnLaFamiliaDesdeTexto("  Zero ")).toEqual({ ok: true, valor: "Zero" });
    expect(nombreEnLaFamiliaDesdeTexto("Sin   azúcar")).toEqual({ ok: true, valor: "Sin azúcar" });
  });
  it("rechaza vacío, sin letras, largo de más y caracteres fuera de la lista", () => {
    expect(nombreEnLaFamiliaDesdeTexto("  ")).toEqual({ ok: false, error: "VACIO" });
    expect(nombreEnLaFamiliaDesdeTexto("500")).toEqual({ ok: false, error: "SIN_LETRAS" });
    expect(
      nombreEnLaFamiliaDesdeTexto("a".repeat(LARGO_MAXIMO_DEL_NOMBRE_EN_LA_FAMILIA + 1)),
    ).toEqual({ ok: false, error: "DEMASIADO_LARGO" });
    expect(nombreEnLaFamiliaDesdeTexto("a".repeat(LARGO_MAXIMO_DEL_NOMBRE_EN_LA_FAMILIA)).ok).toBe(
      true,
    );
    for (const malo of ["<b>x</b>", "Zero 😀", "con\nsalto", "=suma"]) {
      expect(nombreEnLaFamiliaDesdeTexto(malo).ok, malo).toBe(false);
    }
  });
  it("la clave no distingue mayúsculas, como la del nombre de producto", () => {
    expect(claveDelNombreEnLaFamilia("ZERO")).toBe(claveDelNombreEnLaFamilia("Zero"));
    expect(claveDelNombreEnLaFamilia("Zero")).not.toBe(claveDelNombreEnLaFamilia("Zer"));
  });
  it("el largo de la constante es el del CHECK de la migración 0159 (una sola cifra)", () => {
    const sql = readFileSync("migraciones/0159_nombre_en_la_familia.sql", "utf8");
    const check =
      /miembro_nombre_en_familia_ck[\s\S]*?texto_de_catalogo_valido\(nombre_en_familia,\s*(\d+)\)/.exec(
        sql,
      );
    expect(check).not.toBeNull();
    expect(Number(check?.[1])).toBe(LARGO_MAXIMO_DEL_NOMBRE_EN_LA_FAMILIA);
  });
});
