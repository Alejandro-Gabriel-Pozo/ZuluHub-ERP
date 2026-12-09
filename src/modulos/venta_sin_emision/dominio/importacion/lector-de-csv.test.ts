import { describe, expect, it } from "vitest";
import {
  BYTES_MAXIMOS_DEL_ARCHIVO,
  COLUMNAS_MAXIMAS,
  FILAS_MAXIMAS_DE_DATOS,
  CARACTERES_MAXIMOS_POR_CELDA,
} from "./limites";
import { leerCsv } from "./lector-de-csv";

const bytes = (t: string) => new TextEncoder().encode(t);
const leer = (t: string) => leerCsv(bytes(t));
const ok = (t: string) => {
  const r = leer(t);
  if (!r.ok) throw new Error(`se esperaba leer: ${r.error.codigo}`);
  return r.valor;
};

describe("el lector del CSV de ARCA", () => {
  it("separa por «;», respeta comillas, CRLF y LF, y una celda vacía es null", () => {
    expect(ok('"a";"b";"c"\r\n"1";;"3"\n')).toEqual([
      ["a", "b", "c"],
      ["1", null, "3"],
    ]);
  });

  it("una celda entre comillas puede llevar «;», saltos de línea y comillas dobles", () => {
    expect(ok('"x;y";"dice ""hola""";"l1\nl2"')).toEqual([["x;y", 'dice "hola"', "l1\nl2"]]);
  });

  it("«» entre comillas es una celda con texto vacío, no ausente", () => {
    expect(ok('"";a')).toEqual([["", "a"]]);
  });

  it("ignora el BOM y las líneas en blanco del final, y conserva una en el medio", () => {
    expect(ok("﻿a;b\n\nc;d\n\n\n")).toEqual(
      [["a", "b"], [], ["c", "d"]].map((f) => (f.length === 0 ? [null] : f)),
    );
  });

  it("una fórmula es solo texto: no se ejecuta ni se altera", () => {
    expect(ok("=1+1;@x;-5;+3")).toEqual([["=1+1", "@x", "-5", "+3"]]);
  });

  it.each([
    ['"sin cerrar;b', "CSV_MAL_FORMADO"],
    ['a"b;c', "CSV_MAL_FORMADO"],
    ['"a"b;c', "CSV_MAL_FORMADO"],
  ])("%j se rechaza entero", (texto, codigo) => {
    expect(leer(texto)).toEqual({ ok: false, error: { codigo } });
  });

  it("bytes que no son UTF-8 se rechazan; vacío también", () => {
    expect(leerCsv(new Uint8Array([0xff, 0xfe, 0xfa]))).toEqual({
      ok: false,
      error: { codigo: "TEXTO_ILEGIBLE" },
    });
    expect(leerCsv(new Uint8Array(0))).toEqual({ ok: false, error: { codigo: "ARCHIVO_VACIO" } });
    expect(leer("\n\n")).toEqual({ ok: false, error: { codigo: "ARCHIVO_VACIO" } });
  });

  it("los límites se rechazan justo pasados el borde y no antes", () => {
    const celdaJusto = "x".repeat(CARACTERES_MAXIMOS_POR_CELDA);
    expect(leer(celdaJusto).ok).toBe(true);
    expect(leer(`${celdaJusto}x`)).toEqual({
      ok: false,
      error: { codigo: "CELDA_DEMASIADO_LARGA" },
    });
    expect(leer(`"${celdaJusto}x"`)).toEqual({
      ok: false,
      error: { codigo: "CELDA_DEMASIADO_LARGA" },
    });

    const columnasJusto = Array.from({ length: COLUMNAS_MAXIMAS }, () => "a").join(";");
    expect(leer(columnasJusto).ok).toBe(true);
    expect(leer(`${columnasJusto};a`)).toEqual({ ok: false, error: { codigo: "COLUMNAS_DE_MAS" } });

    const filasJusto = Array.from({ length: FILAS_MAXIMAS_DE_DATOS + 1 }, () => "a").join("\n");
    expect(leer(filasJusto).ok).toBe(true);
    expect(leer(`${filasJusto}\na`)).toEqual({ ok: false, error: { codigo: "FILAS_DE_MAS" } });

    expect(leerCsv(new Uint8Array(BYTES_MAXIMOS_DEL_ARCHIVO + 1))).toEqual({
      ok: false,
      error: { codigo: "ARCHIVO_DEMASIADO_GRANDE" },
    });
  });
});
