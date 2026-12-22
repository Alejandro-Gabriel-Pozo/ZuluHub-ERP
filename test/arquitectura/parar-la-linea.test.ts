import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * «Parar la línea» (CLAUDE.md) mira la corrida nocturna de `main` (el `schedule` diario de `ci.yml`) y, mientras exista el CI liviano, la de la rama de integración
 * (`nocturna-de-integracion.yml`). Esta prueba falla si `ci.yml` pierde su `schedule` diario, si falta la nocturna de integración que respalda lo que recortan los pull requests hacia esa
 * rama, o si `CLAUDE.md` deja de nombrar alguna de las dos.
 * LÍMITE: lee texto; que el orquestador mire el resultado cada mañana es proceso.
 */
const RAIZ = join(import.meta.dirname, "../..");

const NOCTURNA_DE_MAIN = /^ {2}schedule:\n(?: {4}#[^\n]*\n)* {4}- cron: "\d+ \d+ \* \* \*"$/m;

/** Lo que está mal en la forma de la nocturna. Vacío = bien. */
function problemas(ci: string, workflows: readonly string[], claude: string): string[] {
  const salida: string[] = [];
  if (!NOCTURNA_DE_MAIN.test(ci)) {
    salida.push(
      "ci.yml no tiene un `schedule` diario: no hay nocturna que respalde lo que un PR recorta",
    );
  }
  if (!workflows.includes("nocturna-de-integracion.yml")) {
    salida.push("falta la nocturna de integración que respalda el CI liviano");
  }
  if (!claude.includes("`nocturna-de-integracion.yml`")) {
    salida.push("CLAUDE.md no nombra la nocturna de integración en «Parar la línea»");
  }
  if (!claude.includes("la nocturna de `main` (`ci.yml`, `schedule` 06:17 UTC")) {
    salida.push("CLAUDE.md no nombra la nocturna de `main` en «Parar la línea»");
  }
  if (!claude.includes("entre las 14:35 y las\n  18:09 UTC (media tarde)")) {
    salida.push("CLAUDE.md no dice que el schedule de GitHub sale a media tarde y no a las 06:17");
  }
  return salida;
}

const CI = readFileSync(join(RAIZ, ".github/workflows/ci.yml"), "utf8");
const CLAUDE = readFileSync(join(RAIZ, "CLAUDE.md"), "utf8");
const WORKFLOWS = readdirSync(join(RAIZ, ".github/workflows"));

describe("parar la línea mira la nocturna de main", () => {
  it("lo real cumple: ci.yml con su schedule diario, la nocturna de integración y CLAUDE.md al día", () => {
    expect(problemas(CI, WORKFLOWS, CLAUDE)).toEqual([]);
  });

  it("violación inyectada: ci.yml sin schedule", () => {
    const sin = CI.replace(/^ {2}schedule:\n(?: {4}[^\n]*\n)+/m, "");
    expect(problemas(sin, WORKFLOWS, CLAUDE)).toEqual([
      "ci.yml no tiene un `schedule` diario: no hay nocturna que respalde lo que un PR recorta",
    ]);
  });

  it("violación inyectada: falta la nocturna de integración", () => {
    const sin = WORKFLOWS.filter((w) => w !== "nocturna-de-integracion.yml");
    expect(problemas(CI, sin, CLAUDE)).toEqual([
      "falta la nocturna de integración que respalda el CI liviano",
    ]);
  });

  it("violación inyectada: CLAUDE.md deja de nombrar la nocturna de integración", () => {
    const sin = CLAUDE.replaceAll("`nocturna-de-integracion.yml`", "la otra");
    expect(problemas(CI, WORKFLOWS, sin)).toEqual([
      "CLAUDE.md no nombra la nocturna de integración en «Parar la línea»",
    ]);
  });

  it("violación inyectada: CLAUDE.md deja de decir que el schedule sale a media tarde (demora de GitHub)", () => {
    const sinAviso = CLAUDE.replace(
      "entre las 14:35 y las\n  18:09 UTC (media tarde)",
      "a las 06:17",
    );
    expect(problemas(CI, WORKFLOWS, sinAviso)).toEqual([
      "CLAUDE.md no dice que el schedule de GitHub sale a media tarde y no a las 06:17",
    ]);
  });

  it("violación inyectada: CLAUDE.md vuelve a hablar de la nocturna de la rama de integración", () => {
    const viejo = CLAUDE.replace(
      "la nocturna de `main` (`ci.yml`, `schedule` 06:17 UTC",
      "la nocturna",
    );
    expect(problemas(CI, WORKFLOWS, viejo)).toEqual([
      "CLAUDE.md no nombra la nocturna de `main` en «Parar la línea»",
    ]);
  });
});
