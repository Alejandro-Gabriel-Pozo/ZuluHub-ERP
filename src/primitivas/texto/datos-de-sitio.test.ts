import { describe, expect, it } from "vitest";
import {
  encabezadoDelSitioDesdeTexto,
  textoDelSitioDesdeTexto,
  signoRechazadoEnElSitio,
  tituloDeLasSucursalesDesdeTexto,
} from "./datos-de-sitio";

describe("textos del sitio", () => {
  it("el encabezado y el título de las sucursales van de 1 a 60", () => {
    for (const f of [encabezadoDelSitioDesdeTexto, tituloDeLasSucursalesDesdeTexto]) {
      expect(f("a".repeat(60)).ok).toBe(true);
      expect(f("a".repeat(61))).toEqual({ ok: false, error: "DEMASIADO_LARGO" });
      expect(f("   ")).toEqual({ ok: false, error: "VACIO" });
    }
  });

  it("conserva los párrafos, unifica los saltos y deja una sola línea en blanco", () => {
    expect(textoDelSitioDesdeTexto("\n Uno. \r\n\r\n\r\n\nDos.\rTres.\n\n")).toEqual({
      ok: true,
      valor: "Uno.\n\nDos.\nTres.",
    });
  });

  it("no admite marcado ni controles en ninguna línea", () => {
    for (const malo of ["<b>hola</b>", "hola\n<script>", "a\u0000b", "uno\n- dos"]) {
      expect(textoDelSitioDesdeTexto(malo), malo).toEqual({
        ok: false,
        error: "CARACTER_PROHIBIDO",
      });
    }
  });

  it("el tope es 1500 contando los saltos", () => {
    expect(textoDelSitioDesdeTexto(`${"a".repeat(749)}\n${"b".repeat(750)}`).ok).toBe(true);
    expect(textoDelSitioDesdeTexto(`${"a".repeat(750)}\n${"b".repeat(750)}`)).toEqual({
      ok: false,
      error: "DEMASIADO_LARGO",
    });
    expect(textoDelSitioDesdeTexto(" \n ")).toEqual({ ok: false, error: "VACIO" });
  });
});

describe("qué signo se rechaza", () => {
  it.each([
    ["hola@posada.com", { signo: "@", alEmpezar: false }],
    ["uno\n- dos", { signo: "-", alEmpezar: true }],
    ["• uno", { signo: "•", alEmpezar: false }],
    ["Vení 🌲", { signo: "🌲", alEmpezar: false }],
    ["Todo bien, «acá».", null],
  ])("%s", (texto, esperado) => {
    expect(signoRechazadoEnElSitio(texto)).toEqual(esperado);
  });
});
