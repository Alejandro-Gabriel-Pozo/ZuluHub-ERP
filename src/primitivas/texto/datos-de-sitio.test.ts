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
    for (const malo of ["<b>hola</b>", "hola\n<script>", "a\u0000b", "uno\n-dos"]) {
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

describe("el texto libre del sitio", () => {
  const LIBRE = [
    "Escribinos: hola@posada.com",
    '“Volver” y ‘quedarse’, "siempre" — sí – claro',
    "- Desayuno\n• Pileta\n◦ Cochera",
    "Vení 🌲 👨‍👩‍👧 👋🏽 ❤️ 🇦🇷",
    "Seguinos… piso 1️⃣",
  ];

  it.each(LIBRE)("va y vuelve igual: %s", (texto) => {
    expect(textoDelSitioDesdeTexto(texto)).toEqual({ ok: true, valor: texto });
  });

  it("la tabulación pegada queda en un espacio y un teléfono puede abrir el renglón", () => {
    expect(textoDelSitioDesdeTexto("tab\t\t ulado\n+54 299 123456\n-\tWifi")).toEqual({
      ok: true,
      valor: "tab ulado\n+54 299 123456\n- Wifi",
    });
  });

  it.each(["<b>hola</b>", "a > b", "uni\u200Ddor suelto", "bi\u202Edi", "a\u000Bb", "-5"])(
    "no entra: %j",
    (texto) => {
      expect(textoDelSitioDesdeTexto(texto).ok).toBe(false);
    },
  );

  it.each(["a\u200B", "👨\u200D", "\u200D👩", "a\uFE0F", "1\u20E3"])(
    "un resto suelto de emoji o un invisible no entra: %j",
    (texto) => {
      expect(textoDelSitioDesdeTexto(texto).ok).toBe(false);
    },
  );

  it("los títulos no suman nada de eso", () => {
    for (const texto of ["hola@posada.com", "Vení 🌲", "• uno"])
      expect(encabezadoDelSitioDesdeTexto(texto).ok).toBe(false);
  });

  it("un emoji cuenta como un carácter", () => {
    expect(textoDelSitioDesdeTexto("🌲".repeat(1500)).ok).toBe(true);
    expect(textoDelSitioDesdeTexto("🌲".repeat(1501)).ok).toBe(false);
  });
});

describe("qué signo se rechaza", () => {
  it.each([
    ["TITULO", "hola@posada.com", { signo: "@", alEmpezar: false }],
    ["TITULO", "- dos", { signo: "-", alEmpezar: true }],
    ["TITULO", "Vení 🌲", { signo: "🌲", alEmpezar: false }],
    ["TEXTO", "hola@posada.com 🌲 <b>", { signo: "<", alEmpezar: false }],
    ["TEXTO", "uno\n-dos", { signo: "-", alEmpezar: true }],
    ["TEXTO", "- dos • «acá»…", null],
    ["TEXTO", "raro\u200Bcero", { signo: null, alEmpezar: false }],
    ["TEXTO", "fin 👨\u200D", { signo: null, alEmpezar: false }],
    ["TITULO", "raro\u200Bcero", { signo: null, alEmpezar: false }],
    ["TITULO", "tab\tulado", { signo: null, alEmpezar: false }],
    ["TEXTO", "tab\tulado\n+54", null],
  ] as const)("%s: %s", (campo, texto, esperado) => {
    expect(signoRechazadoEnElSitio(texto, campo)).toEqual(esperado);
  });
});
