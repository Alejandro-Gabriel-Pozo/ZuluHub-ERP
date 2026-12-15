import { describe, expect, it } from "vitest";
import { letraParaFactura } from "./letra-de-comprobante";
import { letrasQuePuedeEmitir, letrasQuePuedeEmitirDeTexto } from "./letras-que-puede-emitir";

describe("letras que puede emitir un emisor", () => {
  it("responsable inscripto: A y B; monotributo y exento: solo C", () => {
    expect(letrasQuePuedeEmitir("RESPONSABLE_INSCRIPTO")).toEqual(["A", "B"]);
    expect(letrasQuePuedeEmitir("MONOTRIBUTO")).toEqual(["C"]);
    expect(letrasQuePuedeEmitir("EXENTO")).toEqual(["C"]);
  });

  it("coincide con la letra que `letraParaFactura` elige para cada condición del emisor", () => {
    expect(letrasQuePuedeEmitir("RESPONSABLE_INSCRIPTO")).toContain(
      letraParaFactura("RESPONSABLE_INSCRIPTO", "CONSUMIDOR_FINAL"),
    );
    expect(letrasQuePuedeEmitir("RESPONSABLE_INSCRIPTO")).toContain(
      letraParaFactura("RESPONSABLE_INSCRIPTO", "RESPONSABLE_INSCRIPTO"),
    );
    expect(letrasQuePuedeEmitir("MONOTRIBUTO")).toContain(
      letraParaFactura("MONOTRIBUTO", "CONSUMIDOR_FINAL"),
    );
    expect(letrasQuePuedeEmitir("EXENTO")).toContain(
      letraParaFactura("EXENTO", "CONSUMIDOR_FINAL"),
    );
  });

  it("una condición guardada que no es una de las tres no emite ninguna letra: cierra", () => {
    expect(letrasQuePuedeEmitirDeTexto("MONOTRIBUTO")).toEqual(["C"]);
    for (const rara of [null, "", "monotributo", "OTRA", "RESPONSABLE_INSCRIPTO "]) {
      expect(letrasQuePuedeEmitirDeTexto(rara), String(rara)).toBeNull();
    }
  });
});
