import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * La selección por símbolo sobre el repositorio REAL (la regla y sus casos de juguete están en `seleccion-por-simbolo.test.ts`; acá se mide el grafo de verdad, ~30 s, por eso va aparte y fuera del filtro de la
 * mutación). Previene: que el plan por símbolo sume un grupo que el plan actual no corre (dueño, 15/12/2026): sobre cambios simulados en archivos reales, el plan por símbolo es un subconjunto del actual en los dos modos,
 * y un cambio que no es de un export deja el plan igual.
 */

type Modulo = { source: string; dependencies: object[] };
type Dependencias = Record<string, string[]>;
type Grupo = { grupo: string; expandidos: string[] };
type Plan = { grupos: { grupo: string }[] };

const require = createRequire(import.meta.url);
const { leerGrafoCrudo, dependenciasDelGrafo } =
  require("../../arquitectura/grafo-de-importaciones.cjs") as {
    leerGrafoCrudo: (raiz: string) => Modulo[];
    dependenciasDelGrafo: (modulos: Modulo[]) => Dependencias;
  };
const planificador = require("../../arquitectura/planificar-mutacion.cjs") as {
  planificar: (e: { cambios: string[]; grupos: Grupo[]; dependencias: Dependencias }) => Plan;
  expandir: (patrones: string, raiz: string) => string[];
  conEnlacesDelGuardian: (d: Dependencias, archivos: string[]) => Dependencias;
  leerArchivosDelGuardian: (raiz: string) => string[];
};
const { cargarLosGrupos } = require("../../arquitectura/grupos-de-mutacion.cjs") as {
  cargarLosGrupos: (raiz: string) => {
    grupos: { grupo: string; archivos: string; pruebas?: string; minutos?: number }[];
  };
};
const { aristasDeTipoPuro } = require("../../arquitectura/aristas-de-tipo.cjs") as {
  aristasDeTipoPuro: (
    modulos: Modulo[],
    leerTexto: (archivo: string) => string | null,
  ) => Map<string, Set<string>>;
};
const seleccion = require("../../arquitectura/seleccion-por-simbolo.cjs") as {
  MODOS: string[];
  podar: (d: Dependencias, muertas: Map<string, Set<string>>) => Dependencias;
  analizarElCambio: (e: {
    cambios: string[];
    dependencias: Dependencias;
    modulos: Modulo[];
    leerTexto: (a: string) => string | null;
    leerBase: (a: string) => string | null;
  }) => {
    clasificacion: Map<string, { tipo: string }>;
    resultados: Record<string, { dependencias: Dependencias }>;
  };
  gruposDeMas: (actual: { grupo: string }[], seleccion: { grupo: string }[]) => string[];
};

const RAIZ = join(import.meta.dirname, "../..");
const MUESTRA = [
  "src/modulos/fiscal/superficie/facturacion.ts",
  "src/primitivas/dinero/importe.ts",
];

/** Archivos cuyo cambio hoy llega a muchos grupos por aristas de solo tipo (medido el 15/12/2026: 85 grupos contra 23 sin ellas). */
const TIPO_PURO = [
  "src/capacidades/modulos/catalogo-facturacion.ts",
  "src/capacidades/vocabulario/catalogo-caja.ts",
];

describe("selección por símbolo: el repositorio real", () => {
  it("el plan por símbolo es un subconjunto del actual, y un cambio interno deja el plan igual", () => {
    const modulos = leerGrafoCrudo(RAIZ);
    const dependencias = planificador.conEnlacesDelGuardian(
      dependenciasDelGrafo(modulos),
      planificador.leerArchivosDelGuardian(RAIZ),
    );
    const grupos = cargarLosGrupos(RAIZ).grupos.map((g) => ({
      ...g,
      expandidos: planificador.expandir(g.archivos, RAIZ),
    }));
    const base = (archivo: string) => readFileSync(join(RAIZ, archivo), "utf8");
    for (const archivo of MUESTRA) {
      for (const [sufijo, esperaEntero] of [
        ["\nexport const __sondaDelArnes = 1;\n", false],
        ["\nconst __internoDelArnes = 1;\n", true],
      ] as const) {
        const cabeza = `${base(archivo)}${sufijo}`;
        const entrada = { cambios: [archivo], grupos, dependencias };
        const r = seleccion.analizarElCambio({
          ...entrada,
          modulos,
          leerTexto: (a) => (a === archivo ? cabeza : base(a)),
          leerBase: base,
        });
        expect(r.clasificacion.get(archivo)?.tipo).toBe(esperaEntero ? "entero" : "simbolos");
        const actual = planificador.planificar(entrada).grupos;
        for (const modo of seleccion.MODOS) {
          const elegido = planificador.planificar({
            ...entrada,
            dependencias: r.resultados[modo]?.dependencias ?? {},
          }).grupos;
          expect(seleccion.gruposDeMas(actual, elegido), `${archivo} (${modo})`).toEqual([]);
          if (esperaEntero) expect(elegido.map((g) => g.grupo)).toEqual(actual.map((g) => g.grupo));
        }
      }
    }
    // El plan sin aristas de tipo puro (C) tampoco suma grupos: es el actual con menos aristas.
    const sinTipos = seleccion.podar(
      dependencias,
      aristasDeTipoPuro(modulos, (a) => base(a)),
    );
    for (const archivo of [...MUESTRA, ...TIPO_PURO]) {
      const entrada = { cambios: [archivo], grupos, dependencias };
      const actual = planificador.planificar(entrada).grupos;
      const sin = planificador.planificar({ ...entrada, dependencias: sinTipos }).grupos;
      expect(seleccion.gruposDeMas(actual, sin), `${archivo} (sin aristas de tipo)`).toEqual([]);
      expect(sin.length).toBeLessThanOrEqual(actual.length);
    }
  }, 240_000);
});
