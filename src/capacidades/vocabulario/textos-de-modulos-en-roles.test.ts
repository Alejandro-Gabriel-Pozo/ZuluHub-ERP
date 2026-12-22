import { describe, expect, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../modulos/catalogo";
import { CATALOGO_DE_TEXTOS } from "./catalogo";

/**
 * La ficha de un rol agrupa las acciones por módulo y pide `roles.modulo.<módulo>` para el título de cada grupo: sin ese texto la ficha se cae entera («Algo salió mal»).
 * Previene: un módulo nuevo con acciones y sin título (caso real: `presupuestos`, que entró sin `roles.modulo.presupuestos` y rompió la ficha de todos los roles).
 */
type Modulos = Readonly<Record<string, Readonly<{ acciones: Readonly<Record<string, unknown>> }>>>;

const sinTitulo = (modulos: Modulos, textos: Readonly<Record<string, unknown>>): string[] =>
  Object.entries(modulos)
    .filter(([, m]) => Object.keys(m.acciones).length > 0)
    .map(([clave]) => clave)
    .filter((clave) => !Object.hasOwn(textos, `roles.modulo.${clave}`));

describe("todo módulo con acciones tiene su título en la ficha de un rol", () => {
  it("en el catálogo real", () => {
    expect(sinTitulo(CATALOGO_DE_MODULOS, CATALOGO_DE_TEXTOS)).toEqual([]);
  });

  it("falla con un módulo nuevo sin título (violación inyectada) y no exige título a uno sin acciones", () => {
    const modulos: Modulos = {
      nuevo: { acciones: { "nuevo.ver": {} } },
      vacio: { acciones: {} },
    };
    expect(sinTitulo(modulos, CATALOGO_DE_TEXTOS)).toEqual(["nuevo"]);
  });
});
