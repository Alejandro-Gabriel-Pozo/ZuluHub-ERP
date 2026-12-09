import { describe, expect, it } from "vitest";
import {
  centavosDeArca,
  enteroDeArca,
  esMonedaPesos,
  esTipoDeCambioUno,
  fechaDeArca,
} from "./valores-de-arca";

describe("los importes de ARCA", () => {
  it.each([
    ["0,00", 0n],
    ["0", 0n],
    ["10,5", 1050n],
    ["1210,00", 121_000n],
    ["1.210,00", 121_000n],
    ["1.234.567,89", 123_456_789n],
    ["1.234", 123_400n], // el punto es de miles: nunca 1,234
    ["-826,45", -82_645n],
    ["99999999999999,99", 9_999_999_999_999_999n],
  ])("CSV: «%s» → %s centavos", (texto, centavos) => {
    expect(centavosDeArca(texto, "CSV")).toBe(centavos);
  });

  it.each([
    "1210.00", // el CSV usa coma: el punto decimal no se acepta
    "1,234,56",
    "1.23",
    "12.34,56",
    "1.2345,00",
    "01,00",
    "1,",
    ",5",
    "1,234", // más de dos decimales
    "1e3",
    "+1,00",
    " 1,00",
    "1,00 ",
    "",
    "abc",
    "100000000000000000,00", // no entra en numeric(18,2)
  ])("CSV: «%s» no es un importe", (texto) => {
    expect(centavosDeArca(texto, "CSV")).toBeNull();
  });

  it.each([
    ["1210.00", 121_000n],
    ["1210", 121_000n],
    ["628099.19", 62_809_919n],
    ["0.5", 50n],
    ["1.210,00", 121_000n], // un texto con coma se lee como el CSV
    ["-1000.00", -100_000n],
  ])("Excel: «%s» → %s centavos", (texto, centavos) => {
    expect(centavosDeArca(texto, "EXCEL")).toBe(centavos);
  });

  it.each([
    "1.234", // ambiguo: ¿mil doscientos o uno con tres decimales? no se adivina
    "1.2345",
    "1e3",
    "1.0E-2",
    "0.1234567890123",
    "1234.567",
    "1,2,3",
    "",
  ])("Excel: «%s» se rechaza", (texto) => {
    expect(centavosDeArca(texto, "EXCEL")).toBeNull();
  });
});

describe("las fechas de ARCA", () => {
  it("el CSV trae ISO y el Excel dd/mm/aaaa: las dos dan la misma fecha civil", () => {
    expect(fechaDeArca("2026-11-02", "CSV")).toBe("2026-11-02");
    expect(fechaDeArca("02/11/2026", "EXCEL")).toBe("2026-11-02");
  });
  it.each([
    ["CSV", "02/11/2026"],
    ["CSV", "2026-02-31"],
    ["CSV", "2026-13-01"],
    ["CSV", "2026-11-02T10:00:00"],
    ["CSV", "2026-2-3"],
    ["EXCEL", "2026-11-02"],
    ["EXCEL", "31/02/2026"],
    ["EXCEL", "2/11/2026"],
    ["EXCEL", "46054"],
    ["EXCEL", ""],
  ] as const)("%s: «%s» no es una fecha", (formato, texto) => {
    expect(fechaDeArca(texto, formato)).toBeNull();
  });
  it("el 29 de febrero solo existe en año bisiesto", () => {
    expect(fechaDeArca("2028-02-29", "CSV")).toBe("2028-02-29");
    expect(fechaDeArca("2026-02-29", "CSV")).toBeNull();
  });
});

describe("enteros, moneda y tipo de cambio", () => {
  it("el entero es positivo, con tope y acepta ceros a la izquierda", () => {
    expect(enteroDeArca("3", 99999)).toBe(3);
    expect(enteroDeArca("0003", 99999)).toBe(3);
    expect(enteroDeArca("99999", 99999)).toBe(99999);
    for (const malo of ["0", "00", "-1", "1.5", "", "100000", "1e2", " 1"]) {
      expect(enteroDeArca(malo, 99999), malo).toBeNull();
    }
  });
  it("solo «$» (y el código PES de ARCA) es pesos", () => {
    expect(esMonedaPesos("$")).toBe(true);
    expect(esMonedaPesos("PES")).toBe(true);
    for (const otra of ["DOL", "USD", "ARS", "", "$ "])
      expect(esMonedaPesos(otra), otra).toBe(false);
  });
  it("el tipo de cambio vale 1 con cualquier escala; otro valor no; lo ilegible es null", () => {
    for (const uno of ["1", "1,00", "1.00", "1,000000", "1.0"])
      expect(esTipoDeCambioUno(uno), uno).toBe(true);
    for (const otro of ["2", "1,01", "0,99", "1001", "0"])
      expect(esTipoDeCambioUno(otro), otro).toBe(false);
    for (const ilegible of ["", "abc", "-1", "1,2,3", "1e0"])
      expect(esTipoDeCambioUno(ilegible), ilegible).toBeNull();
  });
});
