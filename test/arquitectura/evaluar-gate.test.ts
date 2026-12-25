import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * El Gate es el chequeo requerido de `main`: «saltado por filtro» es correcto, «fallido»,
 * «cancelado» o «saltado porque otro job cayó» no lo es.
 */

type Needs = Record<string, { result: string; outputs?: Record<string, string> }>;
const require = createRequire(import.meta.url);
const { evaluarGate, corridaReemplazada, SALTABLES_EN_PUSH } =
  require("../../arquitectura/evaluar-gate.cjs") as {
    SALTABLES_EN_PUSH: readonly string[];
    evaluarGate: (needs: Needs, evento?: string, base?: string, borrador?: string) => string[];
    corridaReemplazada: (e: {
      needs: Needs;
      evento?: string;
      actual?: string;
      deEstaCorrida?: string;
    }) => boolean;
  };
const RAIZ = join(import.meta.dirname, "../..");

const VERDE: Needs = {
  estatico: { result: "success" },
  guardian: { result: "success" },
  pruebas: { result: "success" },
  seguridad: { result: "success" },
  flujos: { result: "success" },
  web: { result: "success" },
  componentes: { result: "success" },
  recorrido: { result: "success" },
  dependencias: { result: "success" },
  estabilidad: { result: "success" },
  "mutacion-plan": { result: "success", outputs: { hay: "true", estabilidad: "true" } },
  mutacion: { result: "success" },
};
const con = (cambios: Needs): Needs => ({ ...VERDE, ...cambios });
/** El plan terminó bien y dijo que la integración repetida no hace falta. */
const SIN_ESTABILIDAD: Needs = {
  "mutacion-plan": { result: "success", outputs: { hay: "true", estabilidad: "false" } },
  estabilidad: { result: "skipped" },
};

describe("Gate: veredicto sobre los jobs", () => {
  it("todo en verde pasa", () => {
    expect(evaluarGate(VERDE)).toEqual([]);
  });

  it("en push a main, dependencias saltado pasa", () => {
    expect(evaluarGate(con({ dependencias: { result: "skipped" } }), "push")).toEqual([]);
  });

  it.each(["push", "schedule", "pull_request"])("estabilidad en verde pasa en %s", (evento) => {
    expect(evaluarGate(VERDE, evento)).toEqual([]);
  });

  it("mutación saltada porque el plan no encontró grupos que correr pasa", () => {
    const filtrado = con({
      "mutacion-plan": { result: "success", outputs: { hay: "false" } },
      mutacion: { result: "skipped" },
    });
    expect(evaluarGate(filtrado)).toEqual([]);
  });

  it.each(["failure", "cancelled", "skipped"])("mutación %s con grupos por correr falla", (r) => {
    expect(evaluarGate(con({ mutacion: { result: r } }))).toEqual([`mutacion: ${r}`]);
  });

  it.each(["failure", "cancelled"])(
    "mutación %s cuando el plan decía «no hay grupos» falla",
    (r) => {
      const rojo = con({
        "mutacion-plan": { result: "success", outputs: { hay: "false" } },
        mutacion: { result: r },
      });
      expect(evaluarGate(rojo)).toEqual([`mutacion: ${r}`]);
    },
  );

  it("si el plan cayó, la mutación saltada no se toma por «filtrada»", () => {
    const sinPlan = con({
      "mutacion-plan": { result: "failure", outputs: { hay: "false" } },
      mutacion: { result: "skipped" },
    });
    expect(evaluarGate(sinPlan)).toEqual(["mutacion-plan: failure", "mutacion: skipped"]);
  });

  it.each([
    "estatico",
    "guardian",
    "pruebas",
    "seguridad",
    "flujos",
    "web",
    "componentes",
    "recorrido",
  ])("%s fallido o saltado falla", (job) => {
    expect(evaluarGate(con({ [job]: { result: "failure" } }))).toEqual([`${job}: failure`]);
    expect(evaluarGate(con({ [job]: { result: "skipped" } }))).toEqual([`${job}: skipped`]);
  });

  it.each(["dependencias", "estabilidad"])("%s fallido o cancelado falla", (job) => {
    expect(evaluarGate(con({ [job]: { result: "failure" } }), "pull_request")).toEqual([
      `${job}: failure`,
    ]);
    expect(evaluarGate(con({ [job]: { result: "cancelled" } }), "pull_request")).toEqual([
      `${job}: cancelled`,
    ]);
  });

  it("el guardián cancelado también falla (no cuenta como verde)", () => {
    expect(evaluarGate(con({ guardian: { result: "cancelled" } }))).toEqual([
      "guardian: cancelled",
    ]);
  });

  it("un job que falta en `needs` cuenta como fallo", () => {
    const sinPruebas = Object.fromEntries(
      Object.entries(VERDE).filter(([job]) => job !== "pruebas"),
    );
    expect(evaluarGate(sinPruebas)).toEqual(["pruebas: ausente"]);
  });

  it("el guardián ausente de `needs` cuenta como fallo (quitarlo del Gate no lo deja pasar)", () => {
    const sinGuardian = Object.fromEntries(
      Object.entries(VERDE).filter(([job]) => job !== "guardian"),
    );
    expect(evaluarGate(sinGuardian)).toEqual(["guardian: ausente"]);
  });
});

describe("Gate: estabilidad (la integración repetida 12 veces)", () => {
  it("en un pull request, saltada porque el plan dijo «no hace falta» pasa", () => {
    expect(evaluarGate(con(SIN_ESTABILIDAD), "pull_request")).toEqual([]);
  });

  it.each(["schedule", "workflow_dispatch", "", undefined])(
    "con el evento «%s» NO se acepta saltada, ni siquiera si el plan dijo «no hace falta»",
    (evento) => {
      expect(evaluarGate(con(SIN_ESTABILIDAD), evento)).toEqual(["estabilidad: skipped"]);
    },
  );

  it("saltada sin que el plan lo haya pedido falla (otro job caído, un `if` indebido)", () => {
    expect(evaluarGate(con({ estabilidad: { result: "skipped" } }), "pull_request")).toEqual([
      "estabilidad: skipped",
    ]);
  });

  it.each([
    ["sin la salida del plan", { result: "success", outputs: { hay: "true" } }],
    [
      "con una salida distinta de «false»",
      { result: "success", outputs: { estabilidad: "FALSE" } },
    ],
    ["con el plan fallido", { result: "failure", outputs: { estabilidad: "false" } }],
    ["con el plan cancelado", { result: "cancelled", outputs: { estabilidad: "false" } }],
  ])("saltada %s falla en un pull request", (_nombre, plan) => {
    const necesidades = con({ "mutacion-plan": plan, estabilidad: { result: "skipped" } });
    const problemas = evaluarGate(necesidades, "pull_request");
    expect(problemas).toContain("estabilidad: skipped");
  });

  it.each(["failure", "cancelled"])("%s falla aunque el plan haya dicho «no hace falta»", (r) => {
    const necesidades = con({ ...SIN_ESTABILIDAD, estabilidad: { result: r } });
    expect(evaluarGate(necesidades, "pull_request")).toEqual([`estabilidad: ${r}`]);
  });

  it("ausente de `needs` falla", () => {
    const sinEstabilidad = Object.fromEntries(
      Object.entries(VERDE).filter(([job]) => job !== "estabilidad"),
    );
    expect(evaluarGate(sinEstabilidad, "pull_request")).toEqual(["estabilidad: ausente"]);
  });
});

describe("Gate: una corrida REEMPLAZADA por un push nuevo no es una falla (y todo lo demás sigue en rojo)", () => {
  // Qué previene: 24 de 29 Gates rojos (13-15/11/2026) eran solo corridas canceladas por `concurrency` al llegar un push nuevo: un rojo sobre un commit
  // viejo parece una falla y esconde las reales. Lo que NO puede pasar: que una falla real, un timeout o una cancelación a mano del commit vigente
  // salgan en verde. Por eso se exige que la rama YA haya avanzado (SHA distinto), que ningún job haya fallado y que alguno esté cancelado.
  const VIEJO = "a".repeat(40);
  const NUEVO = "b".repeat(40);
  const CANCELADA = con({
    guardian: { result: "cancelled" },
    pruebas: { result: "cancelled" },
    "mutacion-plan": { result: "cancelled" },
    mutacion: { result: "skipped" },
  });
  const reemplazada = (cambios: Partial<Parameters<typeof corridaReemplazada>[0]> = {}) =>
    corridaReemplazada({
      needs: CANCELADA,
      evento: "pull_request",
      actual: NUEVO,
      deEstaCorrida: VIEJO,
      ...cambios,
    });

  it("cancelada por un push posterior (la rama avanzó): es una corrida reemplazada, en pull request y en push", () => {
    expect(reemplazada()).toBe(true);
    expect(reemplazada({ evento: "push" })).toBe(true);
  });

  it("el veredicto de los jobs no cambia: sigue habiendo problemas (el reemplazo solo decide qué hace el paso)", () => {
    expect(evaluarGate(CANCELADA, "pull_request").length).toBeGreaterThan(0);
  });

  it.each([
    [
      "un job FALLÓ, aunque la rama haya avanzado",
      con({ pruebas: { result: "failure" }, guardian: { result: "cancelled" } }),
    ],
    ["un job falló y ninguno se canceló", con({ pruebas: { result: "failure" } })],
    [
      "un job omitido sin que nada se cancelara (un `if` indebido)",
      con({ mutacion: { result: "skipped" } }),
    ],
    [
      "un resultado desconocido",
      con({ pruebas: { result: "algo-raro" }, guardian: { result: "cancelled" } }),
    ],
    [
      "un job sin resultado",
      con({ pruebas: {} as { result: string }, guardian: { result: "cancelled" } }),
    ],
    ["todo en verde (no hay nada que explicar)", VERDE],
  ])("NO es reemplazada: %s", (_, needs) => {
    expect(reemplazada({ needs })).toBe(false);
  });

  it.each([
    ["cancelada por timeout o a mano con la cabeza vigente (mismo SHA)", { actual: VIEJO }],
    ["no se pudo leer la cabeza actual (vacía)", { actual: "" }],
    ["la cabeza actual no es un SHA", { actual: "main" }],
    ["la cabeza de la corrida no es un SHA", { deEstaCorrida: "HEAD" }],
    ["SHA con mayúsculas o de largo incorrecto", { actual: "B".repeat(40) }],
    ["la corrida nocturna", { evento: "schedule" }],
    ["un disparo manual", { evento: "workflow_dispatch" }],
    ["sin evento", { evento: undefined }],
  ] as [string, Partial<Parameters<typeof corridaReemplazada>[0]>][])(
    "NO es reemplazada: %s",
    (_, cambios) => {
      expect(reemplazada(cambios)).toBe(false);
    },
  );

  describe("el paso de verdad (`node arquitectura/evaluar-gate.cjs`): código de salida", () => {
    const correr = (needs: Needs, env: Record<string, string>) =>
      spawnSync("node", [join(RAIZ, "arquitectura/evaluar-gate.cjs")], {
        encoding: "utf8",
        env: {
          NODE_ENV: "test",
          PATH: process.env["PATH"] ?? "",
          NEEDS: JSON.stringify(needs),
          ...env,
        },
      });

    it("reemplazada: sale 0 y lo dice con un aviso que nombra las dos cabezas", () => {
      const r = correr(CANCELADA, {
        EVENTO: "pull_request",
        CABEZA_ACTUAL: NUEVO,
        CABEZA_DE_ESTA_CORRIDA: VIEJO,
      });
      expect(r.status).toBe(0);
      expect(r.stdout).toContain("Corrida reemplazada");
      expect(r.stdout).toContain(NUEVO);
    });

    it.each([
      ["la misma cabeza (cancelada con el commit vigente)", CANCELADA, { CABEZA_ACTUAL: VIEJO }],
      ["sin cabeza actual", CANCELADA, {}],
      [
        "un job fallido con la rama avanzada",
        con({ pruebas: { result: "failure" }, guardian: { result: "cancelled" } }),
        { CABEZA_ACTUAL: NUEVO },
      ],
    ] as [string, Needs, Record<string, string>][])("sale 1 (rojo): %s", (_, needs, env) => {
      const r = correr(needs, { EVENTO: "pull_request", CABEZA_DE_ESTA_CORRIDA: VIEJO, ...env });
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("Gate en rojo");
    });

    it("todo en verde sale 0 sin aviso de reemplazo", () => {
      const r = correr(VERDE, { EVENTO: "push" });
      expect(r.status).toBe(0);
      expect(r.stdout).not.toContain("Corrida reemplazada");
    });
  });

  it("ci.yml: el Gate sigue con `always()` (nunca `!cancelled()`: un Gate omitido contaría como éxito) y recibe las dos cabezas", () => {
    const ci = readFileSync(join(RAIZ, ".github/workflows/ci.yml"), "utf8");
    const gate = ci.slice(ci.indexOf("\n  gate:\n"), ci.indexOf("\n  web:\n"));
    expect(gate).toContain("if: always()");
    expect(gate).not.toContain("cancelled()");
    expect(gate).toContain("CABEZA_ACTUAL: ${{ steps.cabeza.outputs.actual }}");
    expect(gate).toContain(
      "CABEZA_DE_ESTA_CORRIDA: ${{ github.event.pull_request.head.sha || github.sha }}",
    );
  });
});

describe("Gate: un push a main corre solo lo rápido (la mutación y Estabilidad quedan para la nocturna)", () => {
  // Qué previene: ~795 min de máquina por merge a main repitiendo lo que ya corrió en el PR (28 % del consumo medido el 13-16/11/2026). Lo que NO puede
  // pasar: que un push a main con el estático, las pruebas o el recorrido en rojo salga en verde, que un job saltado por otra causa cuente como
  // correcto, o que la nocturna / un disparo a pedido acepten saltar la mutación.
  const RAPIDOS = [
    "estatico",
    "guardian",
    "pruebas",
    "seguridad",
    "flujos",
    "web",
    "componentes",
    "recorrido",
  ];
  const SALTADOS = Object.fromEntries(SALTABLES_EN_PUSH.map((job) => [job, { result: "skipped" }]));
  const PUSH_RAPIDO = con({ ...SALTADOS, dependencias: { result: "skipped" } });

  it("los jobs que se pueden saltar en push son exactamente el plan, la mutación y Estabilidad", () => {
    expect([...SALTABLES_EN_PUSH].sort()).toEqual(["estabilidad", "mutacion", "mutacion-plan"]);
  });

  it("push con lo rápido en verde y los tres saltados pasa", () => {
    expect(evaluarGate(PUSH_RAPIDO, "push")).toEqual([]);
  });

  it.each(SALTABLES_EN_PUSH)("push con solo «%s» saltado (los otros dos corrieron) pasa", (job) => {
    expect(evaluarGate(con({ [job]: { result: "skipped" } }), "push")).toEqual([]);
  });

  it.each(RAPIDOS)("push: «%s» fallido, cancelado, saltado o ausente falla", (job) => {
    for (const result of ["failure", "cancelled", "skipped"]) {
      expect(evaluarGate({ ...PUSH_RAPIDO, [job]: { result } }, "push")).toEqual([
        `${job}: ${result}`,
      ]);
    }
    const sinElJob = Object.fromEntries(Object.entries(PUSH_RAPIDO).filter(([j]) => j !== job));
    expect(evaluarGate(sinElJob, "push")).toEqual([`${job}: ausente`]);
  });

  it.each(SALTABLES_EN_PUSH)(
    "push: si «%s» corre y falla o se cancela, el Gate falla (saltar es una opción, no un perdón)",
    (job) => {
      for (const result of ["failure", "cancelled"]) {
        expect(evaluarGate({ ...PUSH_RAPIDO, [job]: { result } }, "push")).toContain(
          `${job}: ${result}`,
        );
      }
    },
  );

  it.each(["pull_request", "schedule", "workflow_dispatch", "", undefined])(
    "con el evento «%s» el plan, la mutación y Estabilidad saltados NO pasan los tres",
    (evento) => {
      expect(evaluarGate(PUSH_RAPIDO, evento)).toEqual(
        expect.arrayContaining(["mutacion-plan: skipped", "mutacion: skipped"]),
      );
      expect(evaluarGate(PUSH_RAPIDO, evento).some((p) => p.startsWith("estabilidad:"))).toBe(true);
    },
  );

  it("la nocturna y el disparo a pedido siguen exigiendo la mutación completa y Estabilidad", () => {
    for (const evento of ["schedule", "workflow_dispatch"]) {
      expect(evaluarGate(VERDE, evento)).toEqual([]);
      for (const job of SALTABLES_EN_PUSH) {
        expect(evaluarGate(con({ [job]: { result: "skipped" } }), evento)).not.toEqual([]);
      }
    }
  });

  it("el paso de verdad: push rápido sale 0; con las pruebas en rojo sale 1; la nocturna con la mutación saltada sale 1", () => {
    const correr = (needs: Needs, evento: string) =>
      spawnSync("node", [join(RAIZ, "arquitectura/evaluar-gate.cjs")], {
        encoding: "utf8",
        env: {
          NODE_ENV: "test",
          PATH: process.env["PATH"] ?? "",
          NEEDS: JSON.stringify(needs),
          EVENTO: evento,
        },
      });
    expect(correr(PUSH_RAPIDO, "push").status).toBe(0);
    const rojo = correr({ ...PUSH_RAPIDO, pruebas: { result: "failure" } }, "push");
    expect(rojo.status).toBe(1);
    expect(rojo.stderr).toContain("pruebas: failure");
    expect(correr(PUSH_RAPIDO, "schedule").status).toBe(1);
  });

  it("ci.yml: el plan y Estabilidad no corren en push, la mutación no corre sin plan, y hay corrida a pedido", () => {
    const ci = readFileSync(join(RAIZ, ".github/workflows/ci.yml"), "utf8");
    const job = (id: string, siguiente: string) =>
      ci.slice(ci.indexOf(`\n  ${id}:\n`), ci.indexOf(`\n  ${siguiente}:\n`));
    expect(job("mutacion-plan", "mutacion")).toContain("if: github.event_name != 'push'");
    expect(job("estabilidad", "mutacion-plan")).toContain("github.event_name != 'push' &&");
    expect(job("mutacion", "gate")).toContain("needs.mutacion-plan.outputs.hay == 'true'");
    expect(ci).toMatch(/^ {2}workflow_dispatch:\s*$/m);
    expect(ci).toMatch(/^ {2}schedule:\s*$/m);
  });
});

/**
 * BORRADORES (dueño, 01/12/2026): un pull request en borrador corre solo lo rápido y el Gate FALLA mientras sea borrador. Cada caso es una violación inyectada: un borrador con TODO en verde
 * (por ejemplo, de una corrida anterior al cambio a borrador) y un borrador con lo pesado saltado no pueden dar verde; un pull request listo con lo mismo sí.
 */
describe("Gate: borradores", () => {
  const PESADO_SALTADO: Needs = {
    pruebas: { result: "skipped" },
    web: { result: "skipped" },
    componentes: { result: "skipped" },
    recorrido: { result: "skipped" },
    estabilidad: { result: "skipped" },
    mutacion: { result: "skipped" },
  };

  it("un borrador con lo pesado saltado FALLA, con el motivo del borrador", () => {
    const problemas = evaluarGate(con(PESADO_SALTADO), "pull_request", "main", "true");
    expect(problemas).toHaveLength(1);
    expect(problemas[0]).toContain("borrador");
  });

  it("un borrador con TODO en verde también FALLA (nunca mergeable sin haber corrido lo pesado en este estado)", () => {
    expect(evaluarGate(VERDE, "pull_request", "main", "true")).not.toEqual([]);
  });

  it("un pull request listo (borrador «false» o sin dato) se evalúa como siempre", () => {
    expect(evaluarGate(VERDE, "pull_request", "main", "false")).toEqual([]);
    expect(evaluarGate(VERDE, "pull_request", "main", "")).toEqual([]);
    expect(evaluarGate(VERDE, "pull_request", "main")).toEqual([]);
  });

  it("listo y con lo pesado saltado FALLA igual (el salto solo vale por el filtro del plan, no por «no es borrador»)", () => {
    expect(evaluarGate(con(PESADO_SALTADO), "pull_request", "main", "false").join("\n")).toContain(
      "pruebas: skipped",
    );
  });

  it("fuera de un pull request (push a main, nocturna) el borrador no existe: «true» solo llega de un pull request", () => {
    expect(evaluarGate(VERDE, "schedule", undefined, "")).toEqual([]);
  });
});

/**
 * CI liviano (dueño, 25/11/2026): en un pull request hacia la rama de integración se aceptan saltados la mutación, Estabilidad y, si el cambio no toca la web, la compilación de la
 * web, los componentes y el recorrido. Cualquier otra combinación los deja en rojo (fail-closed). Cada caso de abajo es una violación inyectada.
 */
describe("Gate: CI liviano en un pull request hacia la rama de integración", () => {
  const BASE = "integracion/2026-12";
  const LIVIANO_SIN_WEB: Needs = {
    "mutacion-plan": {
      result: "success",
      outputs: { hay: "false", estabilidad: "false", liviano: "true", toca_web: "false" },
    },
    mutacion: { result: "skipped" },
    estabilidad: { result: "skipped" },
    web: { result: "skipped" },
    componentes: { result: "skipped" },
    recorrido: { result: "skipped" },
  };
  const LIVIANO_CON_WEB: Needs = {
    ...LIVIANO_SIN_WEB,
    "mutacion-plan": {
      result: "success",
      outputs: { hay: "false", estabilidad: "false", liviano: "true", toca_web: "true" },
    },
    web: { result: "success" },
    componentes: { result: "success" },
    recorrido: { result: "success" },
  };
  const evaluar = (cambios: Needs, evento = "pull_request", base = BASE) =>
    evaluarGate(con(cambios), evento, base);

  it("VIOLACIÓN: liviano con grupos de dinero (hay == true) y la mutación saltada o fallida queda en rojo", () => {
    for (const resultado of ["skipped", "failure", "cancelled"]) {
      const conDinero = {
        ...LIVIANO_SIN_WEB,
        "mutacion-plan": {
          result: "success",
          outputs: { hay: "true", estabilidad: "false", liviano: "true", toca_web: "false" },
        },
        mutacion: { result: resultado },
      };
      expect(evaluar(conDinero), resultado).toContain(`mutacion: ${resultado}`);
    }
  });

  it("liviano sin tocar la web: mutación, Estabilidad y los tres de la web saltados pasan", () => {
    expect(evaluar(LIVIANO_SIN_WEB)).toEqual([]);
  });

  it("liviano tocando la web: los tres de la web corren y pasan", () => {
    expect(evaluar(LIVIANO_CON_WEB)).toEqual([]);
  });

  it.each(["web", "componentes", "recorrido"])(
    "VIOLACIÓN: liviano con toca_web == true y «%s» saltado queda en rojo",
    (job) => {
      const needs = { ...LIVIANO_CON_WEB, [job]: { result: "skipped" } };
      expect(evaluar(needs)).toEqual([`${job}: skipped`]);
    },
  );

  it.each(["", "true", "algo"])(
    "VIOLACIÓN: toca_web «%s» (vacío o distinto de false) con la web saltada queda en rojo (fail-closed)",
    (valor) => {
      const needs = {
        ...LIVIANO_SIN_WEB,
        "mutacion-plan": {
          result: "success",
          outputs: { hay: "false", estabilidad: "false", liviano: "true", toca_web: valor },
        },
      };
      expect(evaluar(needs)).toEqual([
        "web: skipped",
        "componentes: skipped",
        "recorrido: skipped",
      ]);
    },
  );

  it("VIOLACIÓN: un pull request hacia main con la web saltada queda en rojo aunque el plan diga liviano", () => {
    expect(evaluar(LIVIANO_SIN_WEB, "pull_request", "main")).toEqual([
      "web: skipped",
      "componentes: skipped",
      "recorrido: skipped",
    ]);
    expect(evaluar(LIVIANO_SIN_WEB, "pull_request", "")).toHaveLength(3);
    expect(evaluarGate(con(LIVIANO_SIN_WEB), "pull_request")).toHaveLength(3); // sin base
  });

  it("VIOLACIÓN: la nocturna, la corrida a pedido y un push con la web saltada y el plan liviano quedan en rojo", () => {
    for (const evento of ["schedule", "workflow_dispatch", "push"]) {
      const problemas = evaluar(LIVIANO_SIN_WEB, evento);
      expect(problemas, evento).toEqual(
        expect.arrayContaining(["web: skipped", "componentes: skipped", "recorrido: skipped"]),
      );
    }
  });

  it("VIOLACIÓN: el plan caído (failure) con la web saltada queda en rojo", () => {
    const needs = { ...LIVIANO_SIN_WEB, "mutacion-plan": { result: "failure" } };
    expect(evaluar(needs)).toEqual(
      expect.arrayContaining(["mutacion-plan: failure", "web: skipped"]),
    );
  });

  it("VIOLACIÓN: liviano == false (otro perfil) con la web saltada queda en rojo", () => {
    const needs = {
      ...LIVIANO_SIN_WEB,
      "mutacion-plan": {
        result: "success",
        outputs: { hay: "false", estabilidad: "false", liviano: "false", toca_web: "false" },
      },
    };
    expect(evaluar(needs)).toEqual(["web: skipped", "componentes: skipped", "recorrido: skipped"]);
  });

  it("VIOLACIÓN: liviano con las pruebas, el estático, el guardián o la seguridad saltados queda en rojo", () => {
    for (const job of ["pruebas", "estatico", "guardian", "seguridad", "flujos"]) {
      expect(evaluar({ ...LIVIANO_SIN_WEB, [job]: { result: "skipped" } }), job).toEqual([
        `${job}: skipped`,
      ]);
    }
  });

  it("la web fallida sigue en rojo en liviano (saltar no es fallar)", () => {
    expect(evaluar({ ...LIVIANO_CON_WEB, recorrido: { result: "failure" } })).toEqual([
      "recorrido: failure",
    ]);
  });

  it("el paso de verdad: la rama base llega por BASE_DEL_PR (liviano sale 0; hacia main sale 1)", () => {
    const correr = (base: string) =>
      spawnSync("node", [join(RAIZ, "arquitectura/evaluar-gate.cjs")], {
        encoding: "utf8",
        env: {
          NODE_ENV: "test",
          PATH: process.env["PATH"] ?? "",
          NEEDS: JSON.stringify(con(LIVIANO_SIN_WEB)),
          EVENTO: "pull_request",
          BASE_DEL_PR: base,
        },
      });
    expect(correr(BASE).status).toBe(0);
    const rojo = correr("main");
    expect(rojo.status).toBe(1);
    expect(rojo.stderr).toContain("web: skipped");
  });
});

describe("Gate: la entrada reducida (`NEEDS` campo por campo) falla cerrada", () => {
  const correr = (needs: string | undefined) =>
    spawnSync("node", [join(RAIZ, "arquitectura/evaluar-gate.cjs")], {
      encoding: "utf8",
      env: {
        NODE_ENV: "test",
        PATH: process.env["PATH"] ?? "",
        EVENTO: "pull_request",
        ...(needs === undefined ? {} : { NEEDS: needs }),
      },
    });
  /** Como la arma ci.yml: una expresión que no resuelve a nada deja el campo vacío. */
  const entero = JSON.stringify(VERDE);

  it("la entrada completa y verde sale 0 (control de las siguientes)", () => {
    expect(correr(entero).status).toBe(0);
  });

  it.each([
    ["sin NEEDS", undefined],
    ["vacía", ""],
    ["truncada", entero.slice(0, -10)],
    ["un resultado vacío", JSON.stringify(con({ guardian: { result: "" } }))],
    ["el resultado de dependencias vacío", JSON.stringify(con({ dependencias: { result: "" } }))],
    ["un job rojo", JSON.stringify(con({ recorrido: { result: "failure" } }))],
    [
      "la mutación saltada sin el dato del plan",
      JSON.stringify(
        con({
          "mutacion-plan": { result: "success", outputs: { hay: "" } },
          mutacion: { result: "skipped" },
        }),
      ),
    ],
    [
      "Estabilidad saltada sin el dato del plan",
      JSON.stringify(
        con({
          "mutacion-plan": { result: "success", outputs: { estabilidad: "" } },
          estabilidad: { result: "skipped" },
        }),
      ),
    ],
  ])("sale 1 (rojo): %s", (_, needs) => {
    expect(correr(needs).status).toBe(1);
  });
});
