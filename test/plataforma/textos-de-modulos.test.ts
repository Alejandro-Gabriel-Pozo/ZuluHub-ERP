import { describe, expect, it } from "vitest";
import { rotuloDeModulo } from "../../apps/plataforma/logica/plan";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * Un módulo nuevo necesita su nombre en dos lugares: `roles.modulo.<módulo>` (la ficha de un rol agrupa las acciones por módulo y sin él se cae entera) y el rótulo de la consola de plataforma (sin él
 * muestra la clave cruda). Previene: un módulo que entra sin nombre (caso real: `presupuestos`, que rompió la ficha de todos los roles).
 */
type Modulos = Readonly<Record<string, Readonly<{ acciones: Readonly<Record<string, unknown>> }>>>;

const sinNombre = (
  modulos: Modulos,
  textos: Readonly<Record<string, unknown>>,
  rotulo: (clave: string) => string,
): string[] =>
  Object.entries(modulos).flatMap(([clave, m]) => [
    ...(Object.keys(m.acciones).length > 0 && !Object.hasOwn(textos, `roles.modulo.${clave}`)
      ? [`${clave}: roles`]
      : []),
    ...(rotulo(clave) === clave ? [`${clave}: plataforma`] : []),
  ]);

describe("todo módulo tiene su nombre en la ficha de un rol y en la consola de plataforma", () => {
  it("en el catálogo real", () => {
    expect(sinNombre(CATALOGO_DE_MODULOS, CATALOGO_DE_TEXTOS, rotuloDeModulo)).toEqual([]);
  });

  it("falla con un módulo nuevo sin nombres (violación inyectada); uno sin acciones solo exige el rótulo", () => {
    const modulos: Modulos = {
      nuevo: { acciones: { "nuevo.ver": {} } },
      vacio: { acciones: {} },
    };
    expect(sinNombre(modulos, CATALOGO_DE_TEXTOS, rotuloDeModulo)).toEqual([
      "nuevo: roles",
      "nuevo: plataforma",
      "vacio: plataforma",
    ]);
  });
});
