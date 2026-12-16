import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

/**
 * El oráculo de la selección (`arquitectura/oraculo-de-seleccion.cjs`; PR3 del arnés de selección, dueño, 16/12/2026): compara los planes alternativos con el actual sobre PR ya mergeados y las fallas reales que tuvieron.
 * Cada caso es una violación inyectada o un no-caso: si una alternativa suma un grupo o pierde una falla real, el resumen lo marca.
 */

type Planes = {
  actual: string[];
  estricto?: string[];
  fino?: string[];
  tipo?: string[];
  finoYTipo?: string[];
  minutos: Record<string, number>;
  completo?: boolean;
};
type Corrida = { sha: string; fallas: string[]; planes?: Planes };
type Registro = {
  numero: number;
  sha: string;
  error?: string;
  final?: Planes;
  corridasIlegibles?: number;
  corridas?: Corrida[];
};
type Resumen = {
  pullRequests: number;
  conError: number[];
  planCompleto: number;
  corridasConFalla: number;
  corridasIlegibles: number;
  corridasSinPlanes: { numero: number; sha: string; fallas: string[] }[];
  fallasReales: number;
  fallasFueraDelPlanActual: { numero: number; sha: string; grupo: string }[];
  porAlternativa: Record<
    string,
    {
      prConSaltos: number;
      gruposSaltados: number;
      minutosSaltados: number;
      deMas: { numero: number; sha: string; grupo: string }[];
      perdidas: { numero: number; sha: string; grupo: string }[];
    }
  >;
};

const require = createRequire(import.meta.url);
const { ALTERNATIVAS, compararPlanes, resumir, redactar } =
  require("../../arquitectura/oraculo-de-seleccion.cjs") as {
    ALTERNATIVAS: string[];
    compararPlanes: (
      planes: Planes,
      fallas: string[],
    ) => {
      porAlternativa: Record<
        string,
        { saltados: string[]; minutosSaltados: number; deMas: string[]; perdidas: string[] }
      >;
      fallasFueraDelPlanActual: string[];
    };
    resumir: (registros: Registro[]) => Resumen;
    redactar: (resumen: Resumen) => string;
  };

const MINUTOS = { a: 1.1, b: 2.2, c: 4 };
const planes = (extra: Partial<Planes> = {}): Planes => ({
  actual: ["a", "b", "c"],
  estricto: ["a", "b", "c"],
  fino: ["a"],
  tipo: ["a", "b"],
  finoYTipo: ["a"],
  minutos: MINUTOS,
  ...extra,
});

describe("compararPlanes", () => {
  it("las alternativas son estas, en este orden", () => {
    expect(ALTERNATIVAS).toEqual(["estricto", "fino", "tipo", "finoYTipo"]);
  });

  it("lista lo que cada alternativa saltea, con sus minutos redondeados a un decimal", () => {
    const r = compararPlanes(planes(), []);
    expect(r.porAlternativa["estricto"]).toEqual({
      saltados: [],
      minutosSaltados: 0,
      deMas: [],
      perdidas: [],
    });
    expect(r.porAlternativa["fino"]).toEqual({
      saltados: ["b", "c"],
      minutosSaltados: 6.2,
      deMas: [],
      perdidas: [],
    });
    expect(r.porAlternativa["tipo"]?.saltados).toEqual(["c"]);
    expect(r.porAlternativa["finoYTipo"]?.minutosSaltados).toBe(6.2);
    expect(r.fallasFueraDelPlanActual).toEqual([]);
  });

  it("un grupo que la alternativa suma y el plan actual no tiene es «de más»", () => {
    const r = compararPlanes(planes({ fino: ["a", "z"] }), []);
    expect(r.porAlternativa["fino"]?.deMas).toEqual(["z"]);
    expect(r.porAlternativa["fino"]?.saltados).toEqual(["b", "c"]);
  });

  it("una falla real de un grupo que la alternativa no corre es una pérdida; una que sí corre, no", () => {
    const r = compararPlanes(planes(), ["a", "c"]);
    expect(r.porAlternativa["fino"]?.perdidas).toEqual(["c"]);
    expect(r.porAlternativa["tipo"]?.perdidas).toEqual(["c"]);
    expect(r.porAlternativa["estricto"]?.perdidas).toEqual([]);
  });

  it("una falla de un grupo que ni el plan actual corre se cuenta aparte, no como pérdida", () => {
    const r = compararPlanes(planes(), ["fuera"]);
    expect(r.fallasFueraDelPlanActual).toEqual(["fuera"]);
    expect(r.porAlternativa["fino"]?.perdidas).toEqual([]);
  });

  it("una alternativa que falta se trata como si no corriera nada", () => {
    const sin = planes();
    delete sin.tipo;
    expect(compararPlanes(sin, ["b"]).porAlternativa["tipo"]).toEqual({
      saltados: ["a", "b", "c"],
      minutosSaltados: 7.3,
      deMas: [],
      perdidas: ["b"],
    });
  });

  it("un grupo sin minutos declarados cuenta 0", () => {
    const r = compararPlanes(planes({ minutos: {} }), []);
    expect(r.porAlternativa["fino"]?.minutosSaltados).toBe(0);
  });
});

describe("resumir", () => {
  const registro = (numero: number, extra: Partial<Registro> = {}): Registro => ({
    numero,
    sha: `${String(numero).padStart(8, "0")}ffff`,
    final: planes(),
    corridas: [],
    ...extra,
  });

  it("cuenta PR, planes completos, errores y lo que cada alternativa saltea sobre el estado final", () => {
    const r = resumir([
      registro(1),
      registro(2, {
        final: planes({ completo: true, fino: ["a", "b", "c"], tipo: ["a", "b", "c"] }),
      }),
      registro(3, { error: "se rompió" }),
      { numero: 4, sha: "x", corridas: [] },
    ]);
    expect(r.pullRequests).toBe(4);
    expect(r.conError).toEqual([3, 4]);
    expect(r.planCompleto).toBe(1);
    expect(r.porAlternativa["fino"]).toEqual({
      prConSaltos: 2,
      gruposSaltados: 4,
      minutosSaltados: 12.4,
      deMas: [],
      perdidas: [],
    });
    expect(r.porAlternativa["estricto"]?.prConSaltos).toBe(0);
  });

  it("una falla real de una corrida se compara con los planes de ESA corrida y suma pérdidas", () => {
    const r = resumir([
      registro(7, {
        corridas: [
          { sha: "aaaa1111", fallas: ["c", "a"], planes: planes() },
          { sha: "bbbb2222", fallas: ["a"], planes: planes() },
        ],
      }),
    ]);
    expect(r.corridasConFalla).toBe(2);
    expect(r.fallasReales).toBe(3);
    expect(r.porAlternativa["fino"]?.perdidas).toEqual([
      { numero: 7, sha: "aaaa1111", grupo: "c" },
    ]);
    expect(r.porAlternativa["tipo"]?.perdidas).toEqual([
      { numero: 7, sha: "aaaa1111", grupo: "c" },
    ]);
    expect(r.porAlternativa["estricto"]?.perdidas).toEqual([]);
    // Las corridas con falla no suman «grupos salteados»: eso es solo del estado final.
    expect(r.porAlternativa["fino"]?.gruposSaltados).toBe(2);
  });

  it("los grupos de más y las fallas fuera del plan actual se anotan con su PR y su commit", () => {
    const r = resumir([
      registro(9, {
        final: planes({ fino: ["a", "z"] }),
        corridas: [{ sha: "cccc3333", fallas: ["fuera"], planes: planes() }],
      }),
    ]);
    expect(r.porAlternativa["fino"]?.deMas).toEqual([
      { numero: 9, sha: "00000009ffff", grupo: "z" },
    ]);
    expect(r.fallasFueraDelPlanActual).toEqual([{ numero: 9, sha: "cccc3333", grupo: "fuera" }]);
  });

  it("una corrida cuyos planes no se pudieron recalcular se anota y no se descarta", () => {
    const r = resumir([registro(5, { corridas: [{ sha: "dddd4444", fallas: ["a", "b"] }] })]);
    expect(r.corridasConFalla).toBe(1);
    expect(r.fallasReales).toBe(2);
    expect(r.corridasSinPlanes).toEqual([{ numero: 5, sha: "dddd4444", fallas: ["a", "b"] }]);
    expect(r.porAlternativa["fino"]?.perdidas).toEqual([]);
  });

  it("suma las corridas que la API de GitHub no devolvió y el informe lo dice", () => {
    const r = resumir([
      registro(1, { corridasIlegibles: 2 }),
      registro(2, { corridasIlegibles: 1 }),
      registro(3),
    ]);
    expect(r.corridasIlegibles).toBe(3);
    expect(redactar(r)).toContain("; 3 corrida(s) que la API de GitHub no devolvió.");
    expect(redactar(resumir([registro(4)]))).not.toContain("API de GitHub");
  });

  it("sin registros no hay nada", () => {
    const r = resumir([]);
    expect(r.pullRequests).toBe(0);
    expect(r.porAlternativa["fino"]).toEqual({
      prConSaltos: 0,
      gruposSaltados: 0,
      minutosSaltados: 0,
      deMas: [],
      perdidas: [],
    });
  });
});

describe("redactar", () => {
  it("el resumen sin hallazgos es una tabla y dos líneas", () => {
    const texto = redactar(
      resumir([{ numero: 1, sha: "aaaaaaaa11", final: planes(), corridas: [] }]),
    );
    expect(texto).toBe(
      [
        "Pull requests repasados: 1 (0 con error de cálculo; 0 con plan completo).",
        "Corridas de CI con alguna falla real de mutación: 0 (0 falla(s) de grupo).",
        "",
        "| Plan | PR con grupos salteados | Grupos salteados | Minutos declarados salteados | Grupos de más (error) | Fallas reales perdidas |",
        "| --- | --- | --- | --- | --- | --- |",
        "| estricto | 0 | 0 | 0 | 0 | 0 |",
        "| fino | 1 | 2 | 6.2 | 0 | 0 |",
        "| tipo | 1 | 1 | 4 | 0 | 0 |",
        "| finoYTipo | 1 | 2 | 6.2 | 0 | 0 |",
      ].join("\n"),
    );
  });

  it("las pérdidas, los grupos de más y las fallas fuera del plan se listan con su commit", () => {
    const texto = redactar(
      resumir([
        {
          numero: 2,
          sha: "aaaaaaaa22",
          final: planes({ fino: ["a", "z"] }),
          corridas: [
            { sha: "bbbbbbbb99", fallas: ["c", "fuera"], planes: planes() },
            { sha: "eeeeeeee55", fallas: ["a"] },
          ],
        },
        { numero: 3, sha: "x", error: "falló" },
      ]),
    );
    expect(texto).toContain(
      "Pull requests repasados: 2 (1 con error de cálculo: #3; 0 con plan completo).",
    );
    expect(texto).toContain(
      "Corridas de CI con alguna falla real de mutación: 2 (3 falla(s) de grupo); 1 sin poder recalcular el plan.",
    );
    expect(texto).toContain("- PÉRDIDA (fino): #2 bbbbbbbb: «c»");
    expect(texto).toContain("- PÉRDIDA (tipo): #2 bbbbbbbb: «c»");
    expect(texto).toContain("- DE MÁS (fino): #2 aaaaaaaa: «z»");
    expect(texto).toContain("- falla fuera del plan actual: #2 bbbbbbbb: «fuera»");
  });
});
