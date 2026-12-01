import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * `ci-job-condicionado` prohíbe que un trabajo que corre las pruebas lleve un `if:` (se podría saltear sin que nadie lo note). La ÚNICA excepción (dueño, 01/12/2026, «Si») es la condición de borrador
 * (`github.event.pull_request.draft != true`), y solo si el Gate recibe `BORRADOR` (que lo hace fallar mientras el pull request sea borrador). Previene: un borrador con las pruebas saltadas que queda «verde»
 * y mergeable, y que la excepción se estire a cualquier otra condición. Cada caso de abajo es una violación inyectada contra el `ci.yml` real.
 */
const require = createRequire(import.meta.url);
const { aceptaBorrador } = require("../../arquitectura/contratos/condicion-de-borrador.cjs") as {
  aceptaBorrador: (valor: string, lineasDelGate: readonly string[]) => boolean;
};
const { verificarWorkflowDeCi } =
  require("../../arquitectura/contratos/verificar-mecanismo.cjs") as {
    verificarWorkflowDeCi: (texto: string) => { codigo: string; linea: number }[];
  };

const CI = readFileSync(join(import.meta.dirname, "../../.github/workflows/ci.yml"), "utf8");
/** La condición de borrador, escrita a mano a propósito: si cambia en el verificador, esta prueba lo tiene que notar. */
const CONDICION_DE_BORRADOR = "github.event.pull_request.draft != true";
const GATE_CON = ["          BORRADOR: ${{ github.event.pull_request.draft }}"];

describe("aceptaBorrador", () => {
  it("acepta la condición de borrador si el Gate recibe BORRADOR", () => {
    expect(aceptaBorrador(CONDICION_DE_BORRADOR, GATE_CON)).toBe(true);
    expect(aceptaBorrador(`  ${CONDICION_DE_BORRADOR}  `, GATE_CON)).toBe(true);
    expect(aceptaBorrador(CONDICION_DE_BORRADOR, [`${GATE_CON[0]} # comentario`])).toBe(true);
  });

  it("no la acepta si el Gate no recibe BORRADOR (o lo recibe de otro dato)", () => {
    expect(aceptaBorrador(CONDICION_DE_BORRADOR, [])).toBe(false);
    expect(
      aceptaBorrador(CONDICION_DE_BORRADOR, ["          EVENTO: ${{ github.event_name }}"]),
    ).toBe(false);
    expect(
      aceptaBorrador(CONDICION_DE_BORRADOR, ["          BORRADOR: ${{ github.event_name }}"]),
    ).toBe(false);
    expect(
      aceptaBorrador(CONDICION_DE_BORRADOR, [
        "          # BORRADOR: ${{ github.event.pull_request.draft }}",
      ]),
    ).toBe(false);
  });

  it("no acepta ninguna otra condición, ni siquiera con el Gate bien", () => {
    for (const otra of [
      "github.event.pull_request.draft != false",
      "github.event.pull_request.draft == true",
      "github.event_name == 'workflow_dispatch'",
      `${CONDICION_DE_BORRADOR} && github.event_name == 'push'`,
      "false",
      "",
    ]) {
      expect(aceptaBorrador(otra, GATE_CON), otra).toBe(false);
    }
  });
});

describe("el ci.yml real frente al guardián", () => {
  const codigos = (texto: string) => verificarWorkflowDeCi(texto).map((p) => p.codigo);

  it("cumple (el `if` de borrador en `pruebas` está aceptado)", () => {
    expect(codigos(CI)).toEqual([]);
  });

  it("sin BORRADOR en el Gate, el `if` de `pruebas` vuelve a ser ci-job-condicionado", () => {
    const roto = CI.replace("          BORRADOR: ${{ github.event.pull_request.draft }}\n", "");
    expect(roto).not.toBe(CI);
    expect(codigos(roto)).toEqual(["ci-job-condicionado"]);
  });

  it("otra condición en `pruebas` es ci-job-condicionado", () => {
    const roto = CI.replace(
      "    if: github.event.pull_request.draft != true\n    runs-on",
      "    if: github.event_name != 'schedule'\n    runs-on",
    );
    expect(roto).not.toBe(CI);
    expect(codigos(roto)).toEqual(["ci-job-condicionado"]);
  });
});
