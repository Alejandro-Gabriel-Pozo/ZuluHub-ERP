import { describe, expect, it } from "vitest";
import { clasificarError } from "./respuesta";
import { PARAMETROS_QUE_SON_POSICION, esPosicionPublica } from "./parametros-enteros";

/**
 * Las posiciones públicas (el lugar de una promoción y el plato dentro de su lugar) son una lista cerrada de nombres con UNA forma permitida: de 1 a 3 dígitos ASCII, sin ceros a la izquierda. Previene: que
 * una posición viaje con forma de importe, con signo, con espacios o con dígitos de otro alfabeto, o que se cuele texto libre en un marcador.
 */
describe("las posiciones públicas", () => {
  it("los nombres permitidos son exactamente estos", () => {
    expect([...PARAMETROS_QUE_SON_POSICION]).toEqual(["lugar", "plato"]);
  });

  it.each(["1", "2", "9", "10", "20", "50", "99", "100", "999"])("acepta %s", (valor) => {
    expect(esPosicionPublica(valor)).toBe(true);
  });

  it.each([
    ["cero", "0"],
    ["con cero a la izquierda", "01"],
    ["cuatro dígitos", "1000"],
    ["con signo", "-1"],
    ["con más", "+1"],
    ["decimal", "1.5"],
    ["con forma de importe", "2.000000"],
    ["con espacio", " 2"],
    ["con salto de línea final", "2\n"],
    ["con exponente", "1e2"],
    ["con dígitos de ancho completo", "２"],
    ["con dígitos árabes", "٢"],
    ["texto libre", "Milanesa"],
    ["marcado", "<b>2</b>"],
    ["vacío", ""],
    ["un número", 2],
    ["nulo", null],
    ["indefinido", undefined],
  ])("rechaza un valor %s", (_caso, valor) => {
    expect(esPosicionPublica(valor)).toBe(false);
  });
});

describe("un código con posiciones en el núcleo de respuestas", () => {
  const plato = (parametros: unknown) =>
    clasificarError({ codigo: "CATALOGO_PROMOCION_PLATO_INVALIDO", parametros });
  const GENERICO = { tipo: "PUBLICO", codigo: "CATALOGO_ACCION_NO_PERMITIDA" };

  it("pasa las dos posiciones declaradas y descarta cualquier otra clave", () => {
    expect(plato({ lugar: "2", plato: "1", nombre: "Milanesa", importe: "1.00" })).toEqual({
      tipo: "PUBLICO",
      codigo: "CATALOGO_PROMOCION_PLATO_INVALIDO",
      parametros: { lugar: "2", plato: "1" },
    });
  });

  it.each([
    ["falta el plato", { lugar: "2" }],
    ["falta el lugar", { plato: "1" }],
    ["una posición con forma de importe", { lugar: "2.000000", plato: "1" }],
    ["una posición con texto", { lugar: "Platos", plato: "1" }],
    ["una posición en cero", { lugar: "0", plato: "1" }],
    ["sin parámetros", undefined],
    ["parámetros que no son un objeto", "2"],
  ])("%s: el error CIERRA con el genérico", (_caso, parametros) => {
    expect(plato(parametros)).toEqual(GENERICO);
  });

  it("el código de lugar sin plato solo pide el lugar; un importe no pasa por posición", () => {
    expect(
      clasificarError({ codigo: "CATALOGO_PROMOCION_LUGAR_INVALIDO", parametros: { lugar: "3" } }),
    ).toHaveProperty("parametros", { lugar: "3" });
    expect(
      clasificarError({ codigo: "CATALOGO_PRECIO_DESACTUALIZADO", parametros: { importe: "3" } }),
    ).toHaveProperty("parametros", { importe: "3" });
  });
});
