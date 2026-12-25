import { describe, expect, it } from "vitest";
import { aliasDeCuentaDesdeTexto, cbuDesdeTexto, digitoVerificadorDeBloque } from "./cbu";

/** Un CBU INVENTADO cuyos verificadores se calcularon aparte, con las listas de pesos de la norma (bloque 1: 7,1,3,9,7,1,3; bloque 2: 3,9,7,1,…,3). */
const CBU = "0000123200000000456780";

describe("CBU", () => {
  it("acepta uno con los dos verificadores bien y recorta los extremos", () => {
    expect(cbuDesdeTexto(` ${CBU} `)).toEqual({ ok: true, valor: CBU });
  });

  it("calcula el verificador de cada bloque", () => {
    expect(digitoVerificadorDeBloque("0000123")).toBe(2);
    expect(digitoVerificadorDeBloque("0000000045678")).toBe(0);
    expect(digitoVerificadorDeBloque("1234567")).toBe(4);
    expect(digitoVerificadorDeBloque("1111111")).toBe(9);
  });

  it.each([
    ["vacío", ""],
    ["corto", CBU.slice(1)],
    ["largo", `${CBU}0`],
    ["con guiones", `${CBU.slice(0, 8)}-${CBU.slice(8)}`],
    ["primer verificador mal", `${CBU.slice(0, 7)}3${CBU.slice(8)}`],
    ["segundo verificador mal", `${CBU.slice(0, 21)}1`],
    ["un dígito cambiado", `1${CBU.slice(1)}`],
  ])("rechaza: %s", (_caso, texto) => {
    expect(cbuDesdeTexto(texto)).toEqual({ ok: false, error: "CBU_INVALIDO" });
  });
});

describe("alias de una cuenta", () => {
  it.each(["abc.de", "MI.ALIAS-1", "a".repeat(20)])("acepta %s", (alias) => {
    expect(aliasDeCuentaDesdeTexto(` ${alias} `)).toEqual({ ok: true, valor: alias });
  });

  it.each(["abcde", "a".repeat(21), "con espacio", "con_guion_bajo", "ñandú.alias", ""])(
    "rechaza %s",
    (alias) => {
      expect(aliasDeCuentaDesdeTexto(alias)).toEqual({ ok: false, error: "ALIAS_INVALIDO" });
    },
  );
});
