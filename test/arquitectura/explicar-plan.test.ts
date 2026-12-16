import { mkdtempSync, existsSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Explicabilidad del plan de mutación (`arquitectura/explicar-plan.cjs`; PR1 del arnés de selección, dueño, 15/12/2026). Cada razón con que se explica un grupo tiene acá el cambio que la dispara: si se
 * la quita o se la confunde con otra, el caso falla. Y lo más importante: explicar NO cambia qué corre (el plan es el mismo con y sin `observar`, sobre entradas fijas).
 */

type Dependencias = Record<string, string[]>;
type Grupo = {
  grupo: string;
  archivos: string;
  pruebas?: string;
  minutos?: number;
  expandidos: string[];
};
type Lecturas = Record<string, string[]>;
type Plan = {
  completo: boolean;
  motivo: string;
  grupos: { grupo: string; archivos: string; pruebas: string }[];
  saltados?: string[];
};
type Visto = {
  enElGrafo: Set<string>;
  enApps: Set<string>;
  enDatos: Set<string>;
  afectadas: Map<string, Set<string>>;
  guardianPorDatos: boolean;
  cambiosDeCodigo: string[];
};
type Razon = {
  tipo: string;
  archivo?: string;
  cadena?: string[];
  prueba?: string;
  conTodas?: boolean;
};
type Explicacion = {
  modo: string;
  motivo: string;
  grupos: { grupo: string; minutos: number; razon: Razon; guardian: string | null }[];
  porArchivo: { cambio: string; grupos: number; minutos: number }[];
  sinMedir?: number;
  nodos: { cambio: string; nodo: string; saltos: number; grupos: number }[];
};
type Herramientas = {
  archivoDe: (entrada: string) => string;
  esPruebaDeNode: (archivo: string) => boolean;
  gruposDelPlan: (grupos: readonly object[], cambios: readonly string[]) => readonly object[];
  esDelGuardian: (grupo: { expandidos: readonly string[] }) => boolean;
  pruebasDelFiltro: (
    pruebas: string | undefined,
    universo: readonly string[],
  ) => { corridas: string[]; sinPrueba: string[] };
  raicesGlobales: readonly string[];
  lecturas: Lecturas;
  lecturasDeDatos: Lecturas;
  planificarSolo: (cambio: string) => { grupos: readonly { grupo: string }[] };
};

const require = createRequire(import.meta.url);
const planificador = require("../../arquitectura/planificar-mutacion.cjs") as {
  planificar: (e: {
    cambios: string[];
    grupos: Grupo[];
    dependencias: Dependencias;
    lecturas?: Lecturas;
    lecturasDeDatos?: Lecturas;
    observar?: (visto: Visto) => void;
  }) => Plan;
  archivoDe: Herramientas["archivoDe"];
  esPruebaDeNode: Herramientas["esPruebaDeNode"];
  RAICES_GLOBALES: string[];
  conEnlacesDelGuardian: (d: Dependencias, archivos: string[]) => Dependencias;
};
const { gruposDelPlan, esDelGuardian } = require("../../arquitectura/guardian-en-pr.cjs") as {
  gruposDelPlan: Herramientas["gruposDelPlan"];
  esDelGuardian: Herramientas["esDelGuardian"];
};
const { pruebasDelFiltro } = require("../../arquitectura/grupos-por-filtro.cjs") as {
  pruebasDelFiltro: Herramientas["pruebasDelFiltro"];
};
const explicador = require("../../arquitectura/explicar-plan.cjs") as {
  recorrerHaciaAtras: (d: Dependencias, cambiados: string[]) => Map<string, string>;
  cadenaHasta: (
    archivo: string,
    padre: Map<string, string>,
    cambiados: Set<string>,
  ) => string[] | null;
  razonDelGrupo: (grupo: Grupo, ctx: object) => Razon;
  motivoDelGuardian: (
    grupo: Grupo,
    ctx: {
      guardianPorDatos: boolean;
      cambiosDeCodigo: string[];
      gruposDelPlan: Herramientas["gruposDelPlan"];
    },
  ) => string | null;
  explicarEnElJob: (e: {
    plan: Plan;
    visto: Visto | undefined;
    entrada: {
      cambios: string[];
      grupos: Grupo[];
      dependencias: Dependencias;
      lecturas?: Lecturas;
      lecturasDeDatos?: Lecturas;
    };
    modulos: unknown[];
    h: Record<string, unknown>;
  }) => void;
  explicarElPlan: (e: {
    plan: Plan;
    visto: Visto | undefined;
    grupos: Grupo[];
    dependencias: Dependencias;
    herramientas: Herramientas;
  }) => Explicacion;
  textoDeLaCadena: (cadena: string[], reales: Dependencias) => string;
  textoDeLaRazon: (g: { razon: Razon; guardian: string | null }, reales: Dependencias) => string;
  redactar: (e: Explicacion, reales: Dependencias) => { texto: string; markdown: string };
};

// Grafo de juguete (el de `planificar-mutacion.test.ts`, más una cadena larga y una corta hacia lo mismo).
const REALES: Dependencias = {
  "src/primitivas/resultado.ts": [],
  "src/a/dominio/a.ts": ["src/primitivas/resultado.ts"],
  "src/a/dominio/medio.ts": ["src/primitivas/resultado.ts"],
  "src/a/dominio/a.test.ts": ["src/a/dominio/a.ts"],
  "src/b/dominio/b.ts": ["src/a/dominio/medio.ts"],
  "src/b/dominio/b.test.ts": ["src/b/dominio/b.ts", "src/primitivas/resultado.ts"],
  "src/c/dominio/c.ts": [],
  "src/c/dominio/c.test.ts": ["src/c/dominio/c.ts"],
  "test/utilidades/auxiliar.ts": [],
  "test/integracion/global.ts": [],
  "apps/web/ui/pantalla.ts": [],
  "test/web/lee-pantalla.test.ts": ["src/c/dominio/c.ts"],
  "test/arquitectura/guardian-x.test.ts": [],
  "arquitectura/contratos/regla.cjs": [],
};
const GRUPOS: Grupo[] = [
  {
    grupo: "a",
    archivos: "src/a/dominio/a.ts",
    pruebas: "src/a/dominio/a.test.ts",
    minutos: 4,
    expandidos: ["src/a/dominio/a.ts"],
  },
  {
    grupo: "b",
    archivos: "src/b/dominio/b.ts",
    pruebas: "src/b",
    minutos: 2.5,
    expandidos: ["src/b/dominio/b.ts"],
  },
  {
    grupo: "c",
    archivos: "src/c/dominio/c.ts",
    pruebas: "test/web/lee-pantalla.test.ts",
    minutos: 1,
    expandidos: ["src/c/dominio/c.ts"],
  },
  {
    grupo: "guardián (regla)",
    archivos: "arquitectura/contratos/regla.cjs",
    pruebas: "test/arquitectura/guardian-x.test.ts",
    minutos: 3,
    expandidos: ["arquitectura/contratos/regla.cjs"],
  },
];
const LECTURAS_APPS: Lecturas = { "test/web/lee-pantalla.test.ts": ["apps/web/ui/pantalla.ts"] };
const LECTURAS_DATOS: Lecturas = {
  "test/arquitectura/guardian-x.test.ts": ["arquitectura/deuda/dato.json"],
};

type Corrida = { plan: Plan; visto: Visto | undefined; explicacion: Explicacion };

/** Corre el planificador real sobre el grafo dado y explica lo que eligió. */
function explicar(
  cambios: string[],
  {
    reales = REALES,
    dependencias = reales,
    grupos = GRUPOS,
    lecturas = LECTURAS_APPS,
    lecturasDeDatos = LECTURAS_DATOS,
  }: {
    reales?: Dependencias;
    dependencias?: Dependencias;
    grupos?: Grupo[];
    lecturas?: Lecturas;
    lecturasDeDatos?: Lecturas;
  } = {},
): Corrida {
  let visto: Visto | undefined;
  const entrada = { cambios, grupos, dependencias, lecturas, lecturasDeDatos };
  const plan = planificador.planificar({
    ...entrada,
    observar: (v) => {
      visto = v;
    },
  });
  const explicacion = explicador.explicarElPlan({
    plan,
    visto,
    grupos,
    dependencias,
    herramientas: {
      archivoDe: planificador.archivoDe,
      esPruebaDeNode: planificador.esPruebaDeNode,
      gruposDelPlan,
      esDelGuardian,
      pruebasDelFiltro,
      raicesGlobales: planificador.RAICES_GLOBALES,
      lecturas,
      lecturasDeDatos,
      planificarSolo: (cambio) => planificador.planificar({ ...entrada, cambios: [cambio] }),
    },
  });
  return { plan, visto, explicacion };
}

const razonDe = (c: Corrida, grupo: string): Razon => {
  const g = c.explicacion.grupos.find((x) => x.grupo === grupo);
  if (g === undefined) throw new Error(`el grupo ${grupo} no está explicado`);
  return g.razon;
};

describe("explicar el plan: cada razón con su cambio", () => {
  it("«propio»: cambió un archivo que el grupo muta", () => {
    const c = explicar(["src/a/dominio/a.ts"]);
    expect(razonDe(c, "a")).toEqual({ tipo: "propio", archivo: "src/a/dominio/a.ts" });
  });

  it("«camino»: archivo cambiado ← importaciones ← prueba del filtro, la cadena más corta", () => {
    const c = explicar(["src/primitivas/resultado.ts"]);
    expect(razonDe(c, "b")).toEqual({
      tipo: "camino",
      // b.test.ts importa resultado.ts directo (2 nodos) y también por b → medio (5 nodos): gana la corta.
      cadena: ["src/primitivas/resultado.ts", "src/b/dominio/b.test.ts"],
      prueba: "src/b/dominio/b.test.ts",
      conTodas: false,
    });
    expect(razonDe(c, "a")).toEqual({
      tipo: "camino",
      cadena: ["src/primitivas/resultado.ts", "src/a/dominio/a.ts", "src/a/dominio/a.test.ts"],
      prueba: "src/a/dominio/a.test.ts",
      conTodas: false,
    });
  });

  it("«prueba-cambiada»: cambió una prueba del filtro del grupo", () => {
    const c = explicar(["src/a/dominio/a.test.ts"]);
    expect(razonDe(c, "a")).toEqual({
      tipo: "prueba-cambiada",
      archivo: "src/a/dominio/a.test.ts",
      prueba: "src/a/dominio/a.test.ts",
      conTodas: false,
    });
  });

  it("«global»: lo que vitest carga antes de toda prueba alcanza a las de todos los grupos, sin cadena", () => {
    const c = explicar(["test/integracion/global.ts"], {
      reales: { ...REALES, "test/integracion/global.ts": [] },
    });
    expect(c.plan.grupos.map((g) => g.grupo)).toEqual(["a", "b", "c"]);
    for (const g of ["a", "b", "c"]) {
      expect(razonDe(c, g)).toMatchObject({
        tipo: "global",
        archivo: "test/integracion/global.ts",
      });
    }
  });

  it("«lee-apps»: la prueba lee como texto un archivo de apps/ (un vínculo que el grafo no ve)", () => {
    const c = explicar(["apps/web/ui/pantalla.ts"]);
    expect(razonDe(c, "c")).toEqual({
      tipo: "lee-apps",
      archivo: "apps/web/ui/pantalla.ts",
      prueba: "test/web/lee-pantalla.test.ts",
      conTodas: false,
    });
  });

  it("«lee-datos»: la prueba lee un dato declarado; el grupo del guardián entra por ese dato", () => {
    // Las pruebas del guardián dependen de todo lo que leen (`conEnlacesDelGuardian`): el grupo entra porque su archivo está en el alcance de la prueba que lee el dato.
    const dependencias = planificador.conEnlacesDelGuardian(REALES, [
      "arquitectura/contratos/regla.cjs",
    ]);
    const c = explicar(["arquitectura/deuda/dato.json"], { dependencias });
    expect(razonDe(c, "guardián (regla)")).toEqual({
      tipo: "lee-datos",
      archivo: "arquitectura/deuda/dato.json",
      prueba: "test/arquitectura/guardian-x.test.ts",
      conTodas: false,
    });
    expect(c.explicacion.grupos.map((g) => g.guardian)).toEqual([
      "un dato que leen las pruebas del guardián",
    ]);
  });

  it("un enlace que el guardián declara (no es una importación real) se marca en la cadena", () => {
    const reales = { ...REALES };
    const dependencias = planificador.conEnlacesDelGuardian(reales, [
      "arquitectura/contratos/regla.cjs",
    ]);
    const c = explicar(["arquitectura/contratos/regla.cjs"], { reales, dependencias });
    const g = c.explicacion.grupos.find((x) => x.grupo === "guardián (regla)");
    expect(g?.razon).toEqual({
      tipo: "propio",
      archivo: "arquitectura/contratos/regla.cjs",
    });
    // La prueba del guardián depende de TODO lo que lee: la cadena hacia ella pasa por un enlace declarado, no por un import.
    const padre = explicador.recorrerHaciaAtras(dependencias, ["arquitectura/contratos/regla.cjs"]);
    const cadena = explicador.cadenaHasta(
      "test/arquitectura/guardian-x.test.ts",
      padre,
      new Set(["arquitectura/contratos/regla.cjs"]),
    );
    expect(cadena).toEqual([
      "arquitectura/contratos/regla.cjs",
      "test/arquitectura/guardian-x.test.ts",
    ]);
    expect(explicador.textoDeLaCadena(cadena ?? [], reales)).toBe(
      "arquitectura/contratos/regla.cjs ⟵guardián test/arquitectura/guardian-x.test.ts",
    );
  });

  it("un grupo sin filtro corre con todas las pruebas: se explica por la que ejercita sus archivos", () => {
    const sinFiltro: Grupo[] = [
      {
        grupo: "b",
        archivos: "src/b/dominio/b.ts",
        minutos: 2,
        expandidos: ["src/b/dominio/b.ts"],
      },
    ];
    const c = explicar(["src/primitivas/resultado.ts"], { grupos: sinFiltro });
    expect(razonDe(c, "b")).toEqual({
      tipo: "camino",
      cadena: ["src/primitivas/resultado.ts", "src/b/dominio/b.test.ts"],
      prueba: "src/b/dominio/b.test.ts",
      conTodas: true,
    });
  });

  it("un filtro que no resuelve ninguna prueba también corre con todas (regla ancha)", () => {
    const sinPrueba: Grupo[] = [
      {
        grupo: "b",
        archivos: "src/b/dominio/b.ts",
        pruebas: "src/b/no-existe",
        minutos: 2,
        expandidos: ["src/b/dominio/b.ts"],
      },
    ];
    const c = explicar(["src/primitivas/resultado.ts"], { grupos: sinPrueba });
    expect(razonDe(c, "b")).toMatchObject({ tipo: "camino", conTodas: true });
  });

  it("«sin explicación»: si ninguna prueba se explica, no se inventa nada", () => {
    // Una prueba que el plan consideró afectada pero que ni el grafo, ni las lecturas, ni lo global explican.
    const razon = explicador.razonDelGrupo(GRUPOS[0] as Grupo, {
      enElGrafo: new Set(["src/otro.ts"]),
      enApps: new Set(),
      enDatos: new Set(),
      afectadas: new Map([["src/a/dominio/a.test.ts", new Set(["src/a/dominio/a.ts"])]]),
      padre: new Map(),
      cambiados: new Set(["src/otro.ts"]),
      archivoDe: planificador.archivoDe,
      raicesGlobales: planificador.RAICES_GLOBALES,
      lecturas: {},
      lecturasDeDatos: {},
      universo: ["src/a/dominio/a.test.ts"],
      pruebasDelFiltro,
    });
    expect(razon).toEqual({ tipo: "sin-explicacion" });
    expect(explicador.textoDeLaRazon({ razon, guardian: null }, {})).toBe("sin explicación");
  });
});

describe("explicar el plan: el guardián", () => {
  it("un grupo del guardián que entra porque el PR toca el guardián lo dice", () => {
    const c = explicar(["arquitectura/contratos/regla.cjs"]);
    const g = c.explicacion.grupos.find((x) => x.grupo === "guardián (regla)");
    expect(g?.guardian).toBe("el PR toca el guardián (arquitectura/contratos/regla.cjs)");
  });

  it("un grupo que no es del guardián no lleva motivo de guardián", () => {
    const c = explicar(["src/a/dominio/a.ts"]);
    expect(c.explicacion.grupos.map((g) => g.guardian)).toEqual([null]);
  });
});

describe("explicar el plan: los modos y el resumen", () => {
  it("un plan completo se explica con su motivo, sin recorrer nada", () => {
    const e = explicador.explicarElPlan({
      plan: { completo: true, motivo: "cambia X, que el grafo no explica", grupos: [] },
      visto: undefined,
      grupos: GRUPOS,
      dependencias: REALES,
      herramientas: undefined as unknown as Herramientas,
    });
    expect(e).toEqual({
      modo: "todos",
      motivo: "cambia X, que el grafo no explica",
      grupos: [],
      porArchivo: [],
      nodos: [],
    });
    expect(explicador.redactar(e, REALES).texto).toBe(
      "Explicación: corren TODOS los grupos completos: cambia X, que el grafo no explica.",
    );
  });

  it("un plan sin grupos lo dice", () => {
    const c = explicar(["README.md"]);
    expect(c.visto).toBeUndefined();
    expect(c.explicacion).toEqual({
      modo: "nada",
      motivo: "el PR no cambia nada que afecte a la mutación",
      grupos: [],
      porArchivo: [],
      nodos: [],
    });
    expect(explicador.redactar(c.explicacion, REALES).texto).toBe(
      "Explicación: no corre ningún grupo: el PR no cambia nada que afecte a la mutación.",
    );
  });

  it("cuellos de botella: minutos por archivo cambiado por sí solo y nodos a 1 a 3 saltos", () => {
    const c = explicar(["src/primitivas/resultado.ts", "src/c/dominio/c.ts"]);
    expect(c.explicacion.porArchivo).toEqual([
      { cambio: "src/primitivas/resultado.ts", grupos: 2, minutos: 6.5 },
      { cambio: "src/c/dominio/c.ts", grupos: 1, minutos: 1 },
    ]);
    expect(c.explicacion.nodos).toEqual([
      { cambio: "src/primitivas/resultado.ts", nodo: "src/a/dominio/a.ts", saltos: 1, grupos: 1 },
    ]);
  });

  it("el texto del resumen lista cada grupo con su razón y los cuellos de botella", () => {
    const c = explicar(["src/primitivas/resultado.ts"]);
    expect(explicador.redactar(c.explicacion, REALES).texto).toBe(
      [
        "Explicación (por qué corre cada grupo: archivo cambiado ← importaciones ← prueba):",
        "- a (4 min): src/primitivas/resultado.ts ← src/a/dominio/a.ts ← src/a/dominio/a.test.ts (prueba del grupo)",
        "- b (2.5 min): src/primitivas/resultado.ts ← src/b/dominio/b.test.ts (prueba del grupo)",
        "Cuellos de botella (lo que arrastra cada archivo cambiado por sí solo):",
        "- src/primitivas/resultado.ts: 2 grupo(s), 6.5 min declarados",
        "Nodos a 1 a 3 saltos del cambio por los que pasan más grupos:",
        "- src/primitivas/resultado.ts → src/a/dominio/a.ts (1 salto(s)): 1 grupo(s)",
      ].join("\n"),
    );
    expect(explicador.redactar(c.explicacion, REALES).markdown).toMatch(
      /^### Mutación: por qué corre cada grupo\n\n```text\nExplicación \(por qué/,
    );
  });
});

describe("explicar el plan: NO cambia lo que se elige", () => {
  const ESCENARIOS: string[][] = [
    ["src/a/dominio/a.ts"],
    ["src/primitivas/resultado.ts"],
    ["src/a/dominio/a.test.ts", "src/c/dominio/c.ts"],
    ["test/integracion/global.ts"],
    ["apps/web/ui/pantalla.ts"],
    ["arquitectura/contratos/regla.cjs"],
    ["arquitectura/deuda/dato.json"],
    ["README.md"],
    ["archivo-desconocido.txt"],
    ["src/primitivas/resultado.ts", "src/b/dominio/b.ts", "apps/web/ui/pantalla.ts"],
  ];

  it.each(ESCENARIOS)("el plan es idéntico con y sin observar (%s…)", (...cambios) => {
    const entrada = {
      cambios,
      grupos: GRUPOS,
      dependencias: REALES,
      lecturas: LECTURAS_APPS,
      lecturasDeDatos: LECTURAS_DATOS,
    };
    const sin = planificador.planificar(entrada);
    const con = planificador.planificar({ ...entrada, observar: () => undefined });
    expect(JSON.stringify(con)).toBe(JSON.stringify(sin));
  });

  it("los grupos elegidos de un escenario fijo son estos (no se mueven sin querer)", () => {
    const p = planificador.planificar({
      cambios: ["src/primitivas/resultado.ts", "apps/web/ui/pantalla.ts"],
      grupos: GRUPOS,
      dependencias: REALES,
      lecturas: LECTURAS_APPS,
      lecturasDeDatos: LECTURAS_DATOS,
    });
    expect(p.grupos).toEqual([
      { grupo: "a", archivos: "src/a/dominio/a.ts", pruebas: "src/a/dominio/a.test.ts" },
      { grupo: "b", archivos: "src/b/dominio/b.ts", pruebas: "src/b" },
      { grupo: "c", archivos: "src/c/dominio/c.ts", pruebas: "test/web/lee-pantalla.test.ts" },
    ]);
  });

  it("observar recibe lo calculado solo cuando el plan es por grafo", () => {
    const llamadas: Visto[] = [];
    const entrada = { grupos: GRUPOS, dependencias: REALES };
    planificador.planificar({
      ...entrada,
      cambios: ["archivo-desconocido.txt"],
      observar: (v) => llamadas.push(v),
    });
    planificador.planificar({
      ...entrada,
      cambios: ["README.md"],
      observar: (v) => llamadas.push(v),
    });
    expect(llamadas).toEqual([]);
    planificador.planificar({
      ...entrada,
      cambios: ["src/a/dominio/a.ts"],
      observar: (v) => llamadas.push(v),
    });
    expect(llamadas).toHaveLength(1);
    expect([...(llamadas[0] as Visto).enElGrafo]).toEqual(["src/a/dominio/a.ts"]);
  });
});

// ---- Casos de borde y de orden (cada uno mata un cambio concreto del código) ----

/** Un grafo a partir de aristas «archivo → lo que importa»; todo archivo nombrado es un nodo. */
function grafo(aristas: [string, string][]): Dependencias {
  const d: Dependencias = {};
  for (const [de, a] of aristas) {
    d[de] ??= [];
    d[a] ??= [];
    d[de]?.push(a);
  }
  return d;
}
const grupo = (
  nombre: string,
  archivos: string[],
  pruebas: string | undefined,
  minutos = 1,
): Grupo => ({
  grupo: nombre,
  archivos: archivos.join(","),
  ...(pruebas === undefined ? {} : { pruebas }),
  minutos,
  expandidos: archivos,
});

describe("explicar el plan: el recorrido hacia atrás", () => {
  it("devuelve para cada importador el archivo que lo acerca al cambio, y nada más", () => {
    const padre = explicador.recorrerHaciaAtras(
      grafo([
        ["a", "b"],
        ["b", "c"],
      ]),
      ["c"],
    );
    expect([...padre]).toEqual([
      ["b", "c"],
      ["a", "b"],
    ]);
  });

  it("un archivo que nadie importa no agrega nada, y un importado que no es nodo tampoco", () => {
    expect([...explicador.recorrerHaciaAtras({ a: ["x"] }, ["x"])]).toEqual([["a", "x"]]);
    expect([...explicador.recorrerHaciaAtras({ a: [] }, ["a"])]).toEqual([]);
  });

  it("con dos cambios queda la cadena al más cercano; un ciclo no se recorre dos veces", () => {
    const d = grafo([
      ["t", "m"],
      ["m", "lejos"],
      ["t", "cerca"],
      ["lejos", "t"],
    ]);
    const padre = explicador.recorrerHaciaAtras(d, ["lejos", "cerca"]);
    expect(padre.get("t")).toBe("cerca");
    expect(padre.get("m")).toBe("lejos");
    expect(padre.has("lejos")).toBe(false);
  });

  it("cadenaHasta: la cadena completa, [archivo] si él es un cambio, null si no se alcanza", () => {
    const padre = new Map([
      ["b", "c"],
      ["a", "b"],
    ]);
    expect(explicador.cadenaHasta("a", padre, new Set(["c"]))).toEqual(["c", "b", "a"]);
    expect(explicador.cadenaHasta("c", padre, new Set(["c"]))).toEqual(["c"]);
    expect(explicador.cadenaHasta("z", padre, new Set(["c"]))).toBeNull();
  });
});

describe("explicar el plan: qué prueba explica a un grupo", () => {
  it("entre varias pruebas del filtro gana la de la cadena más corta, sea cual sea el orden", () => {
    for (const [larga, corta] of [
      ["src/ta.test.ts", "src/tb.test.ts"],
      ["src/tb.test.ts", "src/ta.test.ts"],
    ] as const) {
      const g = grafo([
        ["src/g.ts", "src/x.ts"],
        [larga, "src/g.ts"],
        [larga, "src/medio.ts"],
        ["src/medio.ts", "src/cambio.ts"],
        [corta, "src/g.ts"],
        [corta, "src/cambio.ts"],
      ]);
      const c = explicar(["src/cambio.ts"], {
        reales: g,
        grupos: [grupo("g", ["src/g.ts"], "src/ta.test.ts src/tb.test.ts")],
      });
      expect(razonDe(c, "g")).toMatchObject({ tipo: "camino", prueba: corta });
    }
  });

  it("con cadenas del mismo largo gana la primera por nombre", () => {
    const g = grafo([
      ["src/tb.test.ts", "src/g.ts"],
      ["src/tb.test.ts", "src/cambio.ts"],
      ["src/ta.test.ts", "src/g.ts"],
      ["src/ta.test.ts", "src/cambio.ts"],
    ]);
    const c = explicar(["src/cambio.ts"], {
      reales: g,
      grupos: [grupo("g", ["src/g.ts"], "src/ta.test.ts src/tb.test.ts")],
    });
    expect(razonDe(c, "g")).toMatchObject({ prueba: "src/ta.test.ts" });
  });

  it("una lectura (largo 1) le gana a una cadena de importaciones", () => {
    const g = grafo([
      ["src/ta.test.ts", "src/g.ts"],
      ["src/ta.test.ts", "src/cambio.ts"],
      ["src/tb.test.ts", "src/g.ts"],
      ["apps/web/x.ts", "apps/web/y.ts"],
    ]);
    const c = explicar(["src/cambio.ts", "apps/web/x.ts"], {
      reales: g,
      grupos: [grupo("g", ["src/g.ts"], "src/ta.test.ts src/tb.test.ts")],
      lecturas: { "src/tb.test.ts": ["apps/web/x.ts"] },
    });
    expect(razonDe(c, "g")).toMatchObject({ tipo: "lee-apps", prueba: "src/tb.test.ts" });
  });

  it("sin filtro solo cuentan las pruebas que ejercitan algún archivo del grupo", () => {
    const g = grafo([
      ["src/g1.ts", "src/x.ts"],
      ["src/g2.ts", "src/x.ts"],
      // La prueba ajena llega al cambio por el camino más corto pero no ejercita el grupo.
      ["src/ajena.test.ts", "src/cambio.ts"],
      ["src/propia.test.ts", "src/medio.ts"],
      ["src/medio.ts", "src/cambio.ts"],
      ["src/propia.test.ts", "src/g2.ts"],
    ]);
    const c = explicar(["src/cambio.ts"], {
      reales: g,
      grupos: [grupo("g", ["src/g1.ts", "src/g2.ts"], undefined)],
    });
    expect(razonDe(c, "g")).toMatchObject({
      tipo: "camino",
      prueba: "src/propia.test.ts",
      conTodas: true,
    });
  });

  it("un filtro que solo resuelve archivos que no son pruebas se trata como sin resolver", () => {
    const g = grafo([
      ["src/g.ts", "src/cambio.ts"],
      ["src/t.test.ts", "src/g.ts"],
    ]);
    const c = explicar(["src/cambio.ts"], {
      reales: g,
      grupos: [grupo("g", ["src/g.ts"], "src/g.ts")],
    });
    expect(razonDe(c, "g")).toMatchObject({ prueba: "src/t.test.ts", conTodas: true });
  });

  it("un grupo del plan que ya no está definido se explica como «sin explicación», con 0 minutos", () => {
    const e = explicador.explicarElPlan({
      plan: {
        completo: false,
        motivo: "m",
        grupos: [{ grupo: "fantasma", archivos: "x", pruebas: "" }],
      },
      visto: {
        enElGrafo: new Set(["a"]),
        enApps: new Set(),
        enDatos: new Set(),
        afectadas: new Map(),
        guardianPorDatos: false,
        cambiosDeCodigo: ["a"],
      },
      grupos: [],
      dependencias: { a: [] },
      herramientas: {
        archivoDe: planificador.archivoDe,
        esPruebaDeNode: planificador.esPruebaDeNode,
        gruposDelPlan,
        esDelGuardian,
        pruebasDelFiltro,
        raicesGlobales: [],
        lecturas: {},
        lecturasDeDatos: {},
        planificarSolo: () => ({ grupos: [] }),
      },
    });
    expect(e.grupos).toEqual([
      { grupo: "fantasma", minutos: 0, razon: { tipo: "sin-explicacion" }, guardian: null },
    ]);
  });

  it("un plan con grupos pero sin lo visto, o con lo visto y sin grupos, no explica nada", () => {
    const h = undefined as unknown as Herramientas;
    const uno = {
      completo: false,
      motivo: "m",
      grupos: [{ grupo: "g", archivos: "", pruebas: "" }],
    };
    const visto: Visto = {
      enElGrafo: new Set(),
      enApps: new Set(),
      enDatos: new Set(),
      afectadas: new Map(),
      guardianPorDatos: false,
      cambiosDeCodigo: [],
    };
    for (const entrada of [
      { plan: uno, visto: undefined },
      { plan: { ...uno, grupos: [] }, visto },
    ]) {
      expect(
        explicador.explicarElPlan({
          ...entrada,
          grupos: GRUPOS,
          dependencias: REALES,
          herramientas: h,
        }).modo,
      ).toBe("nada");
    }
  });
});

describe("explicar el plan: el guardián, directo", () => {
  const ctx = (extra: object) => ({
    guardianPorDatos: false,
    cambiosDeCodigo: [] as string[],
    gruposDelPlan,
    esDelGuardian,
    ...extra,
  });
  const delGuardian = grupo("g", ["arquitectura/contratos/x.cjs"], undefined);

  it("un grupo que no es del guardián, o sin archivos, no lleva motivo", () => {
    expect(
      explicador.motivoDelGuardian(
        grupo("p", ["src/a.ts"], undefined),
        ctx({ guardianPorDatos: true }),
      ),
    ).toBeNull();
    expect(
      explicador.motivoDelGuardian(
        { ...grupo("v", [], undefined) },
        ctx({ guardianPorDatos: true }),
      ),
    ).toBeNull();
  });

  it("un dato que leen sus pruebas", () => {
    expect(explicador.motivoDelGuardian(delGuardian, ctx({ guardianPorDatos: true }))).toBe(
      "un dato que leen las pruebas del guardián",
    );
  });

  it("el primer cambio que toca el guardián, aunque haya otros antes", () => {
    expect(
      explicador.motivoDelGuardian(
        delGuardian,
        ctx({
          cambiosDeCodigo: ["src/a.ts", "arquitectura/contratos/y.cjs", "arquitectura/z.cjs"],
        }),
      ),
    ).toBe("el PR toca el guardián (arquitectura/contratos/y.cjs)");
  });

  it("si ningún cambio toca el guardián no inventa un motivo", () => {
    expect(
      explicador.motivoDelGuardian(delGuardian, ctx({ cambiosDeCodigo: ["src/a.ts"] })),
    ).toBeNull();
  });
});

describe("explicar el plan: cuellos de botella", () => {
  /** Un cambio con una cadena larga hacia una prueba: cambio ← n1 ← n2 ← n3 ← n4 ← prueba. */
  const larga = grafo([
    ["src/n1.ts", "src/cambio.ts"],
    ["src/n2.ts", "src/n1.ts"],
    ["src/n3.ts", "src/n2.ts"],
    ["src/n4.ts", "src/n3.ts"],
    ["src/g.ts", "src/x.ts"],
    ["src/t.test.ts", "src/n4.ts"],
    ["src/t.test.ts", "src/g.ts"],
  ]);

  it("cuenta solo los nodos a 1 a 3 saltos, cada uno con su número de saltos", () => {
    const c = explicar(["src/cambio.ts"], {
      reales: larga,
      grupos: [grupo("g", ["src/g.ts"], "src/t.test.ts")],
    });
    expect(c.explicacion.nodos).toEqual([
      { cambio: "src/cambio.ts", nodo: "src/n1.ts", saltos: 1, grupos: 1 },
      { cambio: "src/cambio.ts", nodo: "src/n2.ts", saltos: 2, grupos: 1 },
      { cambio: "src/cambio.ts", nodo: "src/n3.ts", saltos: 3, grupos: 1 },
    ]);
    expect(c.explicacion.modo).toBe("por-grafo");
  });

  it("un nodo por el que pasan dos grupos cuenta dos, y la prueba misma nunca es un nodo", () => {
    const g = grafo([
      ["src/n.ts", "src/cambio.ts"],
      ["src/g1.ts", "src/x.ts"],
      ["src/g2.ts", "src/x.ts"],
      ["src/t1.test.ts", "src/n.ts"],
      ["src/t1.test.ts", "src/g1.ts"],
      ["src/t2.test.ts", "src/n.ts"],
      ["src/t2.test.ts", "src/g2.ts"],
      ["src/t3.test.ts", "src/cambio.ts"],
      ["src/t3.test.ts", "src/g3.ts"],
    ]);
    const c = explicar(["src/cambio.ts"], {
      reales: g,
      grupos: [
        grupo("g1", ["src/g1.ts"], "src/t1.test.ts"),
        grupo("g2", ["src/g2.ts"], "src/t2.test.ts"),
        grupo("g3", ["src/g3.ts"], "src/t3.test.ts"),
      ],
    });
    expect(c.explicacion.nodos).toEqual([
      { cambio: "src/cambio.ts", nodo: "src/n.ts", saltos: 1, grupos: 2 },
    ]);
  });

  it("de cada cambio se muestran a lo sumo 5 nodos, los de más grupos primero y los empates por saltos y nombre", () => {
    const aristas: [string, string][] = [];
    const grupos: Grupo[] = [];
    for (const i of [1, 2, 3, 4, 5, 6]) {
      aristas.push(
        [`src/n${i}.ts`, "src/cambio.ts"],
        [`src/t${i}.test.ts`, `src/n${i}.ts`],
        [`src/t${i}.test.ts`, `src/g${i}.ts`],
      );
      grupos.push(grupo(`g${i}`, [`src/g${i}.ts`], `src/t${i}.test.ts`));
    }
    // n6 tiene un grupo más: pasa al frente.
    aristas.push(["src/t7.test.ts", "src/n6.ts"], ["src/t7.test.ts", "src/g7.ts"]);
    grupos.push(grupo("g7", ["src/g7.ts"], "src/t7.test.ts"));
    const c = explicar(["src/cambio.ts"], { reales: grafo(aristas), grupos });
    expect(c.explicacion.nodos.map((n) => [n.nodo, n.grupos])).toEqual([
      ["src/n6.ts", 2],
      ["src/n1.ts", 1],
      ["src/n2.ts", 1],
      ["src/n3.ts", 1],
      ["src/n4.ts", 1],
    ]);
  });

  it("los empates entre nodos se ordenan primero por saltos y después por nombre", () => {
    const g = grafo([
      ["src/b.ts", "src/cambio.ts"],
      ["src/a.ts", "src/b.ts"],
      ["src/z.ts", "src/cambio.ts"],
      ["src/g1.ts", "src/x.ts"],
      ["src/g2.ts", "src/x.ts"],
      ["src/t1.test.ts", "src/a.ts"],
      ["src/t1.test.ts", "src/g1.ts"],
      ["src/t2.test.ts", "src/z.ts"],
      ["src/t2.test.ts", "src/g2.ts"],
    ]);
    const c = explicar(["src/cambio.ts"], {
      reales: g,
      grupos: [
        grupo("g1", ["src/g1.ts"], "src/t1.test.ts"),
        grupo("g2", ["src/g2.ts"], "src/t2.test.ts"),
      ],
    });
    expect(c.explicacion.nodos.map((n) => [n.nodo, n.saltos])).toEqual([
      ["src/b.ts", 1],
      ["src/z.ts", 1],
      ["src/a.ts", 2],
    ]);
  });

  it("los cambios con más grupos van primero y se muestran a lo sumo 8", () => {
    const aristas: [string, string][] = [];
    const grupos: Grupo[] = [];
    const cambios: string[] = [];
    for (let i = 1; i <= 9; i++) {
      cambios.push(`src/c${i}.ts`);
      aristas.push(
        [`src/n${i}.ts`, `src/c${i}.ts`],
        [`src/t${i}.test.ts`, `src/n${i}.ts`],
        [`src/t${i}.test.ts`, `src/g${i}.ts`],
      );
      grupos.push(grupo(`g${i}`, [`src/g${i}.ts`], `src/t${i}.test.ts`));
    }
    // c9 arrastra un grupo más por un segundo camino: tiene que quedar primero aunque sea el último.
    aristas.push(["src/t10.test.ts", "src/n9.ts"], ["src/t10.test.ts", "src/g10.ts"]);
    grupos.push(grupo("g10", ["src/g10.ts"], "src/t10.test.ts"));
    const c = explicar(cambios, { reales: grafo(aristas), grupos });
    const cambiosMostrados = [...new Set(c.explicacion.nodos.map((n) => n.cambio))];
    expect(cambiosMostrados).toHaveLength(8);
    expect(cambiosMostrados[0]).toBe("src/c9.ts");
  });

  it("por archivo: más minutos primero; empate de minutos por grupos; empate total por nombre", () => {
    const g = grafo([
      ["src/gA.ts", "src/x.ts"],
      ["src/gB.ts", "src/x.ts"],
      ["src/gC.ts", "src/x.ts"],
      ["src/gD.ts", "src/x.ts"],
      ["src/gE.ts", "src/x.ts"],
      ["src/tA.test.ts", "src/cA.ts"],
      ["src/tA.test.ts", "src/gA.ts"],
      ["src/tB.test.ts", "src/cB.ts"],
      ["src/tB.test.ts", "src/gB.ts"],
      ["src/tC.test.ts", "src/cC.ts"],
      ["src/tC.test.ts", "src/gC.ts"],
      ["src/tC.test.ts", "src/gD.ts"],
      ["src/tD.test.ts", "src/cD.ts"],
      ["src/tD.test.ts", "src/gE.ts"],
    ]);
    const grupos = [
      grupo("A", ["src/gA.ts"], "src/tA.test.ts", 5),
      grupo("B", ["src/gB.ts"], "src/tB.test.ts", 5),
      grupo("C", ["src/gC.ts"], "src/tC.test.ts", 2),
      grupo("D", ["src/gD.ts"], "src/tC.test.ts", 3),
      grupo("E", ["src/gE.ts"], "src/tD.test.ts", 9),
    ];
    const c = explicar(["src/cB.ts", "src/cA.ts", "src/cC.ts", "src/cD.ts"], { reales: g, grupos });
    expect(c.explicacion.porArchivo).toEqual([
      { cambio: "src/cD.ts", grupos: 1, minutos: 9 },
      { cambio: "src/cC.ts", grupos: 2, minutos: 5 },
      { cambio: "src/cA.ts", grupos: 1, minutos: 5 },
      { cambio: "src/cB.ts", grupos: 1, minutos: 5 },
    ]);
  });

  it("los minutos de cada archivo se redondean a un decimal", () => {
    const g = grafo([
      ["src/t.test.ts", "src/cambio.ts"],
      ["src/t.test.ts", "src/g1.ts"],
      ["src/t.test.ts", "src/g2.ts"],
    ]);
    const c = explicar(["src/cambio.ts"], {
      reales: g,
      grupos: [
        grupo("g1", ["src/g1.ts"], "src/t.test.ts", 0.1),
        grupo("g2", ["src/g2.ts"], "src/t.test.ts", 0.2),
      ],
    });
    expect(c.explicacion.porArchivo).toEqual([
      { cambio: "src/cambio.ts", grupos: 2, minutos: 0.3 },
    ]);
  });

  it("se miden por separado a lo sumo 60 archivos cambiados y se cuenta cuántos quedaron sin medir", () => {
    const aristas: [string, string][] = [
      ["src/t.test.ts", "src/c0.ts"],
      ["src/t.test.ts", "src/g.ts"],
    ];
    const cambios = ["src/c0.ts"];
    for (let i = 1; i < 62; i++) {
      aristas.push(["src/otro.ts", `src/c${i}.ts`]);
      cambios.push(`src/c${i}.ts`);
    }
    const c = explicar(cambios, {
      reales: grafo(aristas),
      grupos: [grupo("g", ["src/g.ts"], "src/t.test.ts")],
    });
    expect(c.explicacion.porArchivo).toHaveLength(60);
    expect(c.explicacion.sinMedir).toBe(2);
    const justo = explicar(cambios.slice(0, 60), {
      reales: grafo(aristas),
      grupos: [grupo("g", ["src/g.ts"], "src/t.test.ts")],
    });
    expect(justo.explicacion.sinMedir).toBe(0);
  });
});

describe("explicar el plan: el texto exacto de cada razón", () => {
  const texto = (razon: Razon, guardian: string | null = null, reales: Dependencias = {}) =>
    explicador.textoDeLaRazon({ razon, guardian }, reales);

  it("una frase por tipo de razón", () => {
    expect(texto({ tipo: "propio", archivo: "src/a.ts" })).toBe("cambió un archivo suyo: src/a.ts");
    expect(texto({ tipo: "prueba-cambiada", archivo: "src/a.test.ts" })).toBe(
      "cambió la prueba src/a.test.ts, que es del grupo",
    );
    expect(texto({ tipo: "global", archivo: "test/integracion/global.ts" })).toBe(
      "test/integracion/global.ts lo carga vitest antes de toda prueba (globalSetup o setupFiles): alcanza a todas",
    );
    expect(texto({ tipo: "lee-apps", archivo: "apps/x.ts", prueba: "src/t.test.ts" })).toBe(
      "la prueba src/t.test.ts lee como texto apps/x.ts (lecturas-de-apps.json)",
    );
    expect(
      texto({ tipo: "lee-datos", archivo: "arquitectura/d.json", prueba: "src/t.test.ts" }),
    ).toBe("la prueba src/t.test.ts lee el dato arquitectura/d.json (lecturas-de-datos.json)");
    expect(texto({ tipo: "sin-explicacion" })).toBe("sin explicación");
    expect(texto({ tipo: "otra-cosa-que-no-existe" })).toBe("sin explicación");
  });

  it("una cadena, con o sin «corre con todas», y con el enlace del guardián marcado", () => {
    const cadena = ["src/c.ts", "src/m.ts", "src/t.test.ts"];
    const reales = { "src/m.ts": ["src/c.ts"] };
    expect(texto({ tipo: "camino", cadena, conTodas: false }, null, reales)).toBe(
      "src/c.ts ← src/m.ts ⟵guardián src/t.test.ts (prueba del grupo)",
    );
    expect(texto({ tipo: "camino", cadena, conTodas: true }, null, reales)).toBe(
      "src/c.ts ← src/m.ts ⟵guardián src/t.test.ts (prueba del grupo, el grupo corre con todas)",
    );
  });

  it("un importador que ni figura en el grafo real es un enlace declarado, no una importación", () => {
    expect(explicador.textoDeLaCadena(["src/c.ts", "src/t.test.ts"], {})).toBe(
      "src/c.ts ⟵guardián src/t.test.ts",
    );
  });

  it("el motivo del guardián se agrega al final de cualquier razón", () => {
    const g = "el PR toca el guardián (x)";
    expect(texto({ tipo: "propio", archivo: "a" }, g)).toBe(
      `cambió un archivo suyo: a [en el plan por: ${g}]`,
    );
    expect(texto({ tipo: "prueba-cambiada", archivo: "a" }, g)).toBe(
      `cambió la prueba a, que es del grupo [en el plan por: ${g}]`,
    );
    expect(texto({ tipo: "sin-explicacion" }, g)).toBe(`sin explicación [en el plan por: ${g}]`);
    expect(texto({ tipo: "global", archivo: "a" }, g)).toMatch(
      / \[en el plan por: el PR toca el guardián \(x\)\]$/,
    );
    expect(texto({ tipo: "lee-apps", archivo: "a", prueba: "p" }, g)).toMatch(
      / \[en el plan por: /,
    );
    expect(texto({ tipo: "lee-datos", archivo: "a", prueba: "p" }, g)).toMatch(
      / \[en el plan por: /,
    );
    expect(texto({ tipo: "camino", cadena: ["a", "b"] }, g, { b: ["a"] })).toBe(
      `a ← b (prueba del grupo) [en el plan por: ${g}]`,
    );
  });
});

describe("explicar el plan: el resumen en casos de borde", () => {
  const base: Explicacion = {
    modo: "por-grafo",
    motivo: "m",
    grupos: [],
    porArchivo: [{ cambio: "src/a.ts", grupos: 0, minutos: 0 }],
    sinMedir: 0,
    nodos: [],
  };

  it("sin nodos dice que ninguno; sin archivos sin medir no agrega la línea", () => {
    expect(explicador.redactar(base, {}).texto).toBe(
      [
        "Explicación (por qué corre cada grupo: archivo cambiado ← importaciones ← prueba):",
        "Cuellos de botella (lo que arrastra cada archivo cambiado por sí solo):",
        "- src/a.ts: 0 grupo(s), 0 min declarados",
        "Nodos a 1 a 3 saltos del cambio por los que pasan más grupos:",
        "- ninguno (ningún grupo se explica por una cadena de importaciones)",
      ].join("\n"),
    );
  });

  it("con archivos sin medir lo avisa, y con nodos no dice «ninguno»", () => {
    const e: Explicacion = {
      ...base,
      sinMedir: 4,
      nodos: [{ cambio: "src/a.ts", nodo: "src/n.ts", saltos: 2, grupos: 7 }],
    };
    expect(explicador.redactar(e, {}).texto).toBe(
      [
        "Explicación (por qué corre cada grupo: archivo cambiado ← importaciones ← prueba):",
        "Cuellos de botella (lo que arrastra cada archivo cambiado por sí solo):",
        "- src/a.ts: 0 grupo(s), 0 min declarados",
        "- (4 archivo(s) más sin medir por separado)",
        "Nodos a 1 a 3 saltos del cambio por los que pasan más grupos:",
        "- src/a.ts → src/n.ts (2 salto(s)): 7 grupo(s)",
      ].join("\n"),
    );
  });

  it("un plan completo y uno vacío tienen el mismo texto en el resumen del job que en el log", () => {
    const todos = explicador.redactar(
      { modo: "todos", motivo: "x", grupos: [], porArchivo: [], nodos: [] },
      {},
    );
    expect(todos.markdown).toBe(todos.texto);
    const nada = explicador.redactar(
      { modo: "nada", motivo: "x", grupos: [], porArchivo: [], nodos: [] },
      {},
    );
    expect(nada.markdown).toBe(nada.texto);
    expect(nada.texto).toBe("Explicación: no corre ningún grupo: x.");
  });
});

describe("explicar el plan: en el job (log y resumen del paso)", () => {
  const directorios: string[] = [];
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    for (const d of directorios.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  const { dependenciasDelGrafo } = require("../../arquitectura/grafo-de-importaciones.cjs") as {
    dependenciasDelGrafo: (modulos: unknown[]) => Dependencias;
  };
  const modulos = Object.entries(REALES).map(([source, destinos]) => ({
    source,
    dependencies: destinos.map((resolved) => ({ resolved, dependencyTypes: ["import"] })),
  }));
  const herramientas = (extra: Record<string, unknown> = {}) => ({
    archivoDe: planificador.archivoDe,
    esPruebaDeNode: planificador.esPruebaDeNode,
    gruposDelPlan,
    esDelGuardian,
    pruebasDelFiltro,
    dependenciasDelGrafo,
    ahora: () => 0,
    leerTexto: () => null,
    leerBase: () => null,
    raicesGlobales: planificador.RAICES_GLOBALES,
    lecturas: LECTURAS_APPS,
    lecturasDeDatos: LECTURAS_DATOS,
    planificar: (e: Parameters<typeof planificador.planificar>[0]) => planificador.planificar(e),
    ...extra,
  });
  /** Corre `explicarEnElJob` y devuelve lo escrito en stdout. */
  function correr(
    cambios: string[],
    entradaExtra: object = {},
    extra: Record<string, unknown> = {},
  ): string {
    const escrito: string[] = [];
    vi.spyOn(process.stdout, "write").mockImplementation((t) => {
      escrito.push(String(t));
      return true;
    });
    const entrada = { cambios, grupos: GRUPOS, dependencias: REALES, ...entradaExtra };
    let visto: Visto | undefined;
    const plan = planificador.planificar({
      ...entrada,
      lecturas: LECTURAS_APPS,
      lecturasDeDatos: LECTURAS_DATOS,
      observar: (v) => {
        visto = v;
      },
    });
    explicador.explicarEnElJob({ plan, visto, entrada, modulos, h: herramientas(extra) });
    return escrito.join("");
  }
  const archivoDeResumen = () => {
    const d = mkdtempSync(join(tmpdir(), "pedernal-resumen-"));
    directorios.push(d);
    return join(d, "resumen.md");
  };

  it("imprime la explicación en el log y la agrega al resumen del paso", () => {
    const resumen = archivoDeResumen();
    vi.stubEnv("GITHUB_STEP_SUMMARY", resumen);
    const salida = correr(["src/primitivas/resultado.ts"]);
    expect(salida.startsWith("Explicación (por qué corre cada grupo:")).toBe(true);
    expect(salida.endsWith("\n")).toBe(true);
    expect(salida).toContain(
      "- a (4 min): src/primitivas/resultado.ts ← src/a/dominio/a.ts ← src/a/dominio/a.test.ts",
    );
    const [explicacion = "", porSimbolo = ""] = salida
      .slice(0, -1)
      .split("\nSelección por símbolo");
    expect(readFileSync(resumen, "utf8")).toBe(
      `### Mutación: por qué corre cada grupo\n\n\`\`\`text\n${explicacion}\n\`\`\`\n\n### Mutación: selección por símbolo\n\n\`\`\`text\nSelección por símbolo${porSimbolo}\n\`\`\`\n`,
    );
  });

  it("sin resumen del paso (variable ausente o vacía) solo imprime y no falla", () => {
    for (const valor of [undefined, ""]) {
      vi.unstubAllEnvs();
      if (valor === undefined) delete process.env["GITHUB_STEP_SUMMARY"];
      else vi.stubEnv("GITHUB_STEP_SUMMARY", valor);
      const salida = correr(["src/primitivas/resultado.ts"]);
      expect(salida).toContain("Explicación (por qué corre");
      expect(salida).not.toContain("no disponible");
    }
  });

  it("el resumen del paso se agrega, no se pisa", () => {
    const resumen = archivoDeResumen();
    vi.stubEnv("GITHUB_STEP_SUMMARY", resumen);
    correr(["src/primitivas/resultado.ts"]);
    correr(["src/primitivas/resultado.ts"]);
    expect(readFileSync(resumen, "utf8").match(/### Mutación: por qué corre/g)).toHaveLength(2);
    expect(existsSync(resumen)).toBe(true);
  });

  it("las lecturas de la entrada mandan; sin ellas valen las de las herramientas", () => {
    vi.stubEnv("GITHUB_STEP_SUMMARY", "");
    const sin = correr(["apps/web/ui/pantalla.ts"], {}, { lecturas: LECTURAS_APPS });
    expect(sin).toContain(
      "la prueba test/web/lee-pantalla.test.ts lee como texto apps/web/ui/pantalla.ts",
    );
    const conEntrada = correr(
      ["apps/web/ui/pantalla.ts"],
      { lecturas: LECTURAS_APPS, lecturasDeDatos: LECTURAS_DATOS },
      { lecturas: {}, lecturasDeDatos: {} },
    );
    expect(conEntrada).toContain("lee como texto apps/web/ui/pantalla.ts");
  });

  it("los datos de la entrada mandan sobre los de las herramientas", () => {
    vi.stubEnv("GITHUB_STEP_SUMMARY", "");
    const dependencias = planificador.conEnlacesDelGuardian(REALES, [
      "arquitectura/contratos/regla.cjs",
    ]);
    const conEntrada = correr(
      ["arquitectura/deuda/dato.json"],
      { dependencias, lecturas: LECTURAS_APPS, lecturasDeDatos: LECTURAS_DATOS },
      { lecturasDeDatos: {} },
    );
    expect(conEntrada).toContain("lee el dato arquitectura/deuda/dato.json");
  });

  it("mide cada archivo cambiado por sí solo con el planificador (un cambio, un plan)", () => {
    vi.stubEnv("GITHUB_STEP_SUMMARY", "");
    const salida = correr(["src/primitivas/resultado.ts", "src/c/dominio/c.ts"]);
    expect(salida).toContain("- src/primitivas/resultado.ts: 2 grupo(s), 6.5 min declarados");
    expect(salida).toContain("- src/c/dominio/c.ts: 1 grupo(s), 1 min declarados");
  });

  it("si la explicación falla lo dice y no lanza (el plan ya está publicado)", () => {
    vi.stubEnv("GITHUB_STEP_SUMMARY", "");
    const rota = (lanzar: () => never) =>
      correr(["src/a/dominio/a.ts"], {}, { dependenciasDelGrafo: lanzar });
    expect(
      rota(() => {
        throw new Error("boom");
      }),
    ).toMatch(
      /^Explicación no disponible \(no afecta al plan\): boom\nSelección por símbolo no disponible \(no afecta al plan\): boom\n/,
    );
    expect(
      rota(() => {
        const lanzar: (valor: unknown) => never = (valor) => {
          throw valor;
        };
        lanzar("texto suelto");
      }),
    ).toMatch(/^Explicación no disponible \(no afecta al plan\): texto suelto\n/);
  });

  it("si falla la selección por símbolo o el resumen del paso, lo dice y la explicación sale igual", () => {
    vi.stubEnv("GITHUB_STEP_SUMMARY", "");
    const sin = correr(
      ["src/a/dominio/a.ts"],
      {},
      {
        leerBase: () => {
          throw new Error("sin git");
        },
      },
    );
    expect(sin).toContain("Explicación (por qué corre cada grupo:");
    expect(sin).toContain("Selección por símbolo no disponible (no afecta al plan): sin git\n");
    vi.stubEnv("GITHUB_STEP_SUMMARY", join(tmpdir(), "pedernal-no-existe", "x", "resumen.md"));
    const sinResumen = correr(["src/a/dominio/a.ts"]);
    expect(sinResumen).toContain("Resumen del paso no disponible (no afecta al plan): ");
    expect(sinResumen).toContain("Explicación (por qué corre cada grupo:");
  });

  it("con varias lecturas del mismo test, vale la que coincide aunque no sea la primera", () => {
    const c = explicar(["apps/web/ui/pantalla.ts"], {
      lecturas: {
        "test/web/lee-pantalla.test.ts": ["apps/otra/cosa.ts", "apps/web/ui/pantalla.ts"],
      },
    });
    expect(razonDe(c, "c")).toMatchObject({ tipo: "lee-apps", archivo: "apps/web/ui/pantalla.ts" });
  });

  it("un filtro con una prueba que resuelve y otra que no también corre con todas", () => {
    const c = explicar(["src/primitivas/resultado.ts"], {
      grupos: [grupo("b", ["src/b/dominio/b.ts"], "src/b/dominio/b.test.ts src/no/existe.test.ts")],
    });
    expect(razonDe(c, "b")).toMatchObject({ tipo: "camino", conTodas: true });
  });
});
