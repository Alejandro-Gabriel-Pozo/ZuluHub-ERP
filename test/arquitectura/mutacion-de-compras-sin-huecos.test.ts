import { globSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { cargarLosGrupos } = require("../../arquitectura/grupos-de-mutacion.cjs") as {
  cargarLosGrupos: (raiz: string) => {
    grupos: { grupo: string; archivos: string; pruebas?: string; nivel: string }[];
  };
};
const { expandir, archivoDe } = require("../../arquitectura/planificar-mutacion.cjs") as {
  expandir: (patrones: string, raiz: string) => string[];
  archivoDe: (entrada: string) => string;
};

/**
 * La mutación del dominio de compras está partida en varios grupos «compras (dominio, parte N)» para que ningún job pase de ~25 min (dueño, 06/12/2026; el grupo único de la parte 2 llegó a 76 min).
 * Todos corren la MISMA suite (`src/modulos/compras`); cambia qué archivos muta cada uno y el NIVEL: las partes son CRITICO y el reparto del gasto (dinero centavo por centavo) es DINERO_EXACTO. Los avisos de la factura tienen grupo propio (CRITICO) para que su umbral no se
 * promedie con el de otros archivos.
 *
 * Previene: que al repartir (o al agregar un archivo nuevo a `src/modulos/compras/dominio`) un archivo quede sin mutar o se mute dos veces. Pasar de dos grupos a seis movió 46 archivos entre grupos a mano;
 * `planificar-mutacion.test.ts` ya exige que todo archivo de `mutate` esté en exactamente un grupo, pero NO ve el inverso: un archivo nuevo de la carpeta que ningún patrón alcanza. El último grupo
 * («parte 6») trae el patrón `dominio/**` menos los archivos de los demás: es el que absorbe lo nuevo, así que nada queda fuera sin que esta prueba lo diga.
 * Límite: mira solo `src/modulos/compras/dominio` (los demás módulos tienen otros grupos); un archivo `*.test.ts` no se muta y no cuenta.
 */
const RAIZ = join(import.meta.dirname, "../..");
const CARPETA = "src/modulos/compras/dominio";
const GRUPO_DE_DINERO = "compras (reparto del gasto)";
const ARCHIVO_DE_DINERO = `${CARPETA}/reparto-del-gasto.ts`;
const ES_PARTE = /^compras \(dominio, parte \d+\)$/;
const GRUPO_DE_AVISOS = "compras (avisos de la factura)";
const esGrupoDeCompras = (grupo: string) =>
  ES_PARTE.test(grupo) || grupo === GRUPO_DE_DINERO || grupo === GRUPO_DE_AVISOS;
const nivelEsperado = (grupo: string) => (grupo === GRUPO_DE_DINERO ? "DINERO_EXACTO" : "CRITICO");
const ES_PRUEBA = /\.test\.[cm]?[jt]sx?$/;

interface GrupoExpandido {
  grupo: string;
  archivos: readonly string[];
}

/** Los problemas de un reparto de archivos entre grupos: archivos sin grupo, en más de un grupo o que ningún archivo real respalda. Lista vacía si está bien. */
function problemasDelReparto(
  reales: readonly string[],
  grupos: readonly GrupoExpandido[],
): string[] {
  const problemas: string[] = [];
  const propietarios = new Map<string, string[]>();
  for (const { grupo, archivos } of grupos) {
    for (const archivo of archivos)
      propietarios.set(archivo, [...(propietarios.get(archivo) ?? []), grupo]);
  }
  for (const archivo of reales) {
    const enGrupos = propietarios.get(archivo) ?? [];
    if (enGrupos.length === 0) problemas.push(`${archivo}: ningún grupo de compras lo muta`);
    if (enGrupos.length > 1) {
      problemas.push(`${archivo}: lo mutan ${enGrupos.length} grupos (${enGrupos.join(" y ")})`);
    }
  }
  for (const archivo of propietarios.keys()) {
    if (!reales.includes(archivo)) problemas.push(`${archivo}: un grupo lo muta pero no existe`);
  }
  return problemas;
}

describe("la mutación de compras (dominio): cada archivo en exactamente un grupo", () => {
  const todos = cargarLosGrupos(RAIZ).grupos.filter((g) => esGrupoDeCompras(g.grupo));
  const grupos: GrupoExpandido[] = todos.map((g) => ({
    grupo: g.grupo,
    archivos: expandir(g.archivos, RAIZ).map(archivoDe),
  }));
  const reales = globSync(`${CARPETA}/**/*.ts`, { cwd: RAIZ })
    .map((r) => r.split("\\").join("/"))
    .filter((r) => !ES_PRUEBA.test(r))
    .sort();

  it("hay grupos de compras y la carpeta tiene archivos (con la lista vacía todo pasaría)", () => {
    expect(grupos.length).toBeGreaterThanOrEqual(2);
    expect(reales.length).toBeGreaterThan(10);
  });

  it("todo archivo de la carpeta está en exactamente un grupo, y los grupos no mutan nada de más", () => {
    expect(problemasDelReparto(reales, grupos)).toEqual([]);
  });

  it("todos los grupos de compras corren la misma suite (partir no cambia qué prueba cada mutante)", () => {
    expect(new Set(todos.map((g) => g.pruebas))).toEqual(new Set(["src/modulos/compras"]));
  });

  it("cada grupo tiene SU nivel: las partes CRITICO y el reparto del gasto DINERO_EXACTO", () => {
    for (const g of todos) expect(g.nivel, g.grupo).toBe(nivelEsperado(g.grupo));
  });

  it("el reparto del gasto lo muta el grupo de dinero, y ese grupo no muta nada más", () => {
    expect(grupos.find((g) => g.grupo === GRUPO_DE_DINERO)?.archivos).toEqual([ARCHIVO_DE_DINERO]);
  });
});

describe("problemasDelReparto: las violaciones se ven", () => {
  const reales = ["d/a.ts", "d/b.ts", "d/c.ts"];

  it("un reparto completo y sin repetidos no tiene problemas", () => {
    expect(
      problemasDelReparto(reales, [
        { grupo: "p1", archivos: ["d/a.ts"] },
        { grupo: "p2", archivos: ["d/b.ts", "d/c.ts"] },
      ]),
    ).toEqual([]);
  });

  it("VIOLACIÓN: un archivo nuevo que ningún grupo alcanza", () => {
    expect(
      problemasDelReparto(reales, [
        { grupo: "p1", archivos: ["d/a.ts"] },
        { grupo: "p2", archivos: ["d/b.ts"] },
      ]),
    ).toEqual(["d/c.ts: ningún grupo de compras lo muta"]);
  });

  it("VIOLACIÓN: un archivo que mutan dos grupos (sus mutantes correrían dos veces)", () => {
    expect(
      problemasDelReparto(reales, [
        { grupo: "p1", archivos: ["d/a.ts", "d/b.ts"] },
        { grupo: "p2", archivos: ["d/b.ts", "d/c.ts"] },
      ]),
    ).toEqual(["d/b.ts: lo mutan 2 grupos (p1 y p2)"]);
  });

  it("VIOLACIÓN: un grupo que nombra un archivo que ya no existe", () => {
    expect(
      problemasDelReparto(reales, [
        { grupo: "p1", archivos: ["d/a.ts", "d/viejo.ts"] },
        { grupo: "p2", archivos: ["d/b.ts", "d/c.ts"] },
      ]),
    ).toEqual(["d/viejo.ts: un grupo lo muta pero no existe"]);
  });

  it("VIOLACIÓN: sin ningún grupo, todos los archivos quedan sin mutar", () => {
    expect(problemasDelReparto(reales, [])).toHaveLength(3);
  });
});
