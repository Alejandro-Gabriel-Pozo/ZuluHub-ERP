import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

/**
 * Recorte de la mutación en un PR (`recortar` de `planificar`, `soloPropios` de `grupos-por-filtro.cjs`): en un PR de código corre solo el grupo que tiene un archivo suyo cambiado o una prueba de su filtro cambiada;
 * el que solo se alcanza por dependencia queda para la nocturna. No recorta con datos, apps, guardián ni un plan completo. Previene: pagar en cada PR la mutación de grupos que el cambio no tocó (medido: el plan tipo suma ~8.000 min
 * declarados sobre 40 PR y los grupos con un archivo cambiado, ~220). Cada caso es una violación inyectada.
 */

type Plan = { completo: boolean; motivo: string; grupos: { grupo: string }[]; saltados?: string[] };
type Grupo = {
  grupo: string;
  archivos: string;
  pruebas?: string;
  expandidos: string[];
};
const require = createRequire(import.meta.url);
const { planificar } = require("../../arquitectura/planificar-mutacion.cjs") as {
  planificar: (e: {
    cambios: string[];
    grupos: Grupo[];
    dependencias: Record<string, string[]>;
    recortar?: boolean;
  }) => Plan;
};
const { tocaElGuardian } = require("../../arquitectura/guardian-en-pr.cjs") as {
  tocaElGuardian: (cambios: string[]) => boolean;
};

const A = "src/a/dominio/a.ts";
const B = "src/b/dominio/b.ts";
const COMUN = "src/comun/dominio/comun.ts";
const PRUEBA_A = "src/a/dominio/a.test.ts";
const DEPENDENCIAS: Record<string, string[]> = {
  [A]: [COMUN],
  [B]: [COMUN],
  [COMUN]: [],
  [PRUEBA_A]: [A],
  "src/b/dominio/b.test.ts": [B],
  "apps/web/app/pantalla.tsx": [COMUN],
  "arquitectura/unica.cjs": [],
  "test/integracion/global.ts": [],
  "test/integracion/topes.ts": [],
};
const GRUPOS: Grupo[] = [
  { grupo: "a", archivos: A, pruebas: "src/a", expandidos: [A] },
  { grupo: "b", archivos: B, pruebas: "src/b", expandidos: [B] },
  { grupo: "sin filtro", archivos: B, expandidos: [B] },
  { grupo: "sin resolver", archivos: B, pruebas: "src/b src/no-existe", expandidos: [B] },
];
const plan = (cambios: string[], recortar = true): Plan =>
  planificar({ cambios, grupos: GRUPOS, dependencias: DEPENDENCIAS, recortar });
const nombres = (p: Plan) => p.grupos.map((g) => g.grupo).sort();

describe("recorte de la mutación: solo el grupo con algo propio cambiado", () => {
  it("un cambio en un archivo común no corre los grupos que lo alcanzan solo por dependencia; sin recorte sí (violación inyectada)", () => {
    expect(nombres(plan([COMUN], false))).toEqual(["a", "b", "sin filtro", "sin resolver"]);
    expect(nombres(plan([COMUN]))).toEqual(["sin filtro", "sin resolver"]);
    expect(plan([COMUN]).saltados?.some((s) => s.startsWith("a: solo la alcanza la prueba"))).toBe(
      true,
    );
    expect(plan([COMUN]).saltados?.[0]).toContain("queda para la nocturna");
  });

  it("el recorte nunca está encendido por omisión", () => {
    expect(
      nombres(planificar({ cambios: [COMUN], grupos: GRUPOS, dependencias: DEPENDENCIAS })),
    ).toEqual(["a", "b", "sin filtro", "sin resolver"]);
  });

  it("un archivo propio cambiado corre su grupo y solo ese", () => {
    expect(nombres(plan([A]))).toEqual(["a"]);
  });

  it("una prueba del filtro cambiada corre su grupo (si no, debilitar una prueba pasaría sin mutar)", () => {
    expect(nombres(plan([PRUEBA_A]))).toEqual(["a"]);
  });

  it("un grupo sin filtro o con una entrada que no resuelve conserva la regla ancha", () => {
    const n = nombres(plan([COMUN]));
    expect(n).toContain("sin filtro");
    expect(n).toContain("sin resolver");
  });

  it("un cambio en una app no impide el recorte, pero tocar el guardián o un archivo que el grafo no explica sí", () => {
    expect(nombres(plan([COMUN, "apps/web/app/pantalla.tsx"]))).toEqual([
      "sin filtro",
      "sin resolver",
    ]);
    expect(nombres(plan([COMUN, "arquitectura/unica.cjs"]))).toEqual([
      "a",
      "b",
      "sin filtro",
      "sin resolver",
    ]);
    const completo = plan([COMUN, "tsconfig.json"]);
    expect(completo.completo).toBe(true);
    expect(nombres(completo)).toEqual(["a", "b", "sin filtro", "sin resolver"]);
  });

  it("nunca agrega un grupo que el plan sin recorte no tendría", () => {
    for (const cambios of [[COMUN], [A], [B], [PRUEBA_A], [A, B]]) {
      const sin = new Set(nombres(plan(cambios, false)));
      for (const g of nombres(plan(cambios)))
        expect(sin.has(g), `${cambios.join(",")}: ${g}`).toBe(true);
    }
  });

  it("tocaElGuardian: el código, los contratos, la deuda, las pruebas de arquitectura y los workflows sí; producto no", () => {
    expect(tocaElGuardian(["arquitectura/x.cjs"])).toBe(true);
    expect(tocaElGuardian(["arquitectura/deuda/x.json"])).toBe(true);
    expect(tocaElGuardian(["test/arquitectura/x.test.ts"])).toBe(true);
    expect(tocaElGuardian([".github/workflows/ci.yml"])).toBe(true);
    expect(tocaElGuardian(["src/a/dominio/a.ts", "apps/web/app/x.tsx"])).toBe(false);
    expect(tocaElGuardian([])).toBe(false);
  });
});
