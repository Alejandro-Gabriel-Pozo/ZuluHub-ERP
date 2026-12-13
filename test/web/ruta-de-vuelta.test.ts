import { describe, expect, it } from "vitest";
import {
  LARGO_MAXIMO_DE_LA_RUTA_DE_VUELTA,
  rutaDeVueltaValida,
  volverCon,
} from "../../apps/web/ui/navegacion/ruta-de-vuelta";

/**
 * La ruta de vuelta de `/clientes/nuevo?volver=` (DEC-RES-048): solo una ruta relativa interna con el conjunto permitido; todo lo demás se ignora. Es dato hostil (lo manda la dirección).
 * Previene: la redirección abierta tras «Guardar» (`//evil.com`, `/\evil.com`, `https://…`, `javascript:`, `/%2F%2Fevil`, `/a/../..`), los espacios y los controles.
 */
describe("rutaDeVueltaValida", () => {
  it.each([
    "/reservas/vincular-cliente?reservaId=4f1c2b3a-8a4d-4e55-9b0a-1c2d3e4f5a6b",
    "/reservas/reserva?id=4f1c2b3a-8a4d-4e55-9b0a-1c2d3e4f5a6b",
    "/clientes",
    "/",
    "/a/b-c_d.e~f?x=1&y=2+3%20z",
  ])("deja pasar la ruta interna %s", (ruta) => {
    expect(rutaDeVueltaValida(ruta)).toBe(ruta);
  });

  it.each([
    ["//evil.com", "dos barras: el navegador la toma por otro sitio"],
    ["/\\evil.com", "barra y barra invertida"],
    ["\\\\evil.com", "barras invertidas"],
    ["https://x", "con esquema"],
    ["javascript:alert(1)", "esquema que ejecuta"],
    ["data:text/html,x", "esquema de datos"],
    ["/%2F%2Fevil", "barras escritas con %2F"],
    ["/%2f%2fevil.com", "barras escritas con %2f"],
    ["/%5Cevil.com", "barra invertida escrita con %5C"],
    ["/a/%2e%2e/b", "puntos escritos con %2e"],
    ["/a/../..", "sube de carpeta"],
    ["/a/./b", "segmento punto"],
    ["/..", "segmento doble punto"],
    ["/a b", "con un espacio"],
    [" /a", "con un espacio al principio"],
    ["/a\nb", "con un salto de línea"],
    ["/a\r\nLocation: x", "con retorno de carro"],
    ["/a\tb", "con tabulador"],
    ["/a\u0000b", "con un nulo"],
    ["/a@evil.com", "con arroba"],
    ["/a:b", "con dos puntos"],
    ["/a#frag", "con fragmento"],
    ["/ñandú", "letras fuera del conjunto"],
    ["/a//b", "dos barras en el medio"],
    ["/a?next=//evil.com", "dos barras en la consulta"],
    ["", "vacía"],
    ["a/b", "relativa sin barra"],
    ["?a=b", "solo consulta"],
  ])("rechaza %j (%s)", (ruta) => {
    expect(rutaDeVueltaValida(ruta)).toBeNull();
  });

  it.each([undefined, null, 1, {}, ["/a"], true])("rechaza lo que no es un texto (%j)", (valor) => {
    expect(rutaDeVueltaValida(valor)).toBeNull();
  });

  it("acepta hasta el largo máximo y rechaza uno más", () => {
    const hasta = `/${"a".repeat(LARGO_MAXIMO_DE_LA_RUTA_DE_VUELTA - 1)}`;
    expect(rutaDeVueltaValida(hasta)).toBe(hasta);
    expect(rutaDeVueltaValida(`${hasta}a`)).toBeNull();
  });
});

describe("volverCon", () => {
  it("suma el id con `?` si la ruta no tiene consulta y con `&` si ya la tiene", () => {
    expect(volverCon("/reservas/reserva", "parteId", "p-1")).toBe("/reservas/reserva?parteId=p-1");
    expect(volverCon("/reservas/vincular-cliente?reservaId=r-1", "parteId", "p-1")).toBe(
      "/reservas/vincular-cliente?reservaId=r-1&parteId=p-1",
    );
  });

  it("escribe el id codificado: no puede salirse de su parámetro", () => {
    expect(volverCon("/a", "parteId", "x&y=1#z")).toBe("/a?parteId=x%26y%3D1%23z");
  });
});
