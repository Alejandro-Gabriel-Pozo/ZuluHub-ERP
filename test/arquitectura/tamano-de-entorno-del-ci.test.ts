import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * El tamaño de lo que `ci.yml` pasa por variable de entorno y CRECE con la cantidad de grupos de mutación.
 *
 * Previene: que el CI se corte con «Argument list too long» sin aviso (pasó con `NEEDS: ${{ toJSON(needs) }}` en el job Gate): Linux admite 131.072 bytes por variable. `GRUPOS_DEL_PLAN` (job
 * `mutacion-plan`) lleva los datos de todos los grupos; esta prueba falla al llegar al 80 % del tope, con margen para rediseñarlo antes de que el CI se rompa.
 */
const RAIZ = join(import.meta.dirname, "../..");
const TOPE_DE_LINUX = 131_072;
const AVISO = Math.floor(TOPE_DE_LINUX * 0.8);

/** Lo que ocupa una variable de entorno: `NOMBRE=valor` y el cero final. */
const ocupa = (nombre: string, valor: string): number =>
  Buffer.byteLength(`${nombre}=${valor}`, "utf8") + 1;

/** La salida `grupos` del plan con TODOS los grupos (nocturna y pull request final): el caso más grande. */
function gruposDelPlanCompleto(): string {
  const carpeta = mkdtempSync(join(tmpdir(), "plan-"));
  const salida = join(carpeta, "salida");
  try {
    const r = spawnSync("node", [join(RAIZ, "arquitectura/planificar-mutacion.cjs")], {
      cwd: RAIZ,
      encoding: "utf8",
      env: {
        NODE_ENV: "test",
        PATH: process.env["PATH"] ?? "",
        GITHUB_EVENT_NAME: "schedule",
        GITHUB_OUTPUT: salida,
      },
    });
    expect(r.status, r.stderr).toBe(0);
    const valor = /^grupos=(.*)$/m.exec(readFileSync(salida, "utf8"))?.[1];
    if (valor === undefined) throw new Error("el plan no escribió la salida `grupos`");
    return valor;
  } finally {
    rmSync(carpeta, { recursive: true, force: true });
  }
}

describe("tamaño del entorno del CI que crece con los grupos de mutación", () => {
  it("la variable que se mide es la que usa ci.yml (si cambia, hay que medir la nueva)", () => {
    const ci = readFileSync(join(RAIZ, ".github/workflows/ci.yml"), "utf8");
    expect(ci).toContain("GRUPOS_DEL_PLAN: ${{ steps.plan.outputs.grupos }}");
  });

  it("GRUPOS_DEL_PLAN con todos los grupos queda por debajo del 80 % del tope", () => {
    const grupos = gruposDelPlanCompleto();
    expect((JSON.parse(grupos) as unknown[]).length).toBeGreaterThan(100);
    expect(ocupa("GRUPOS_DEL_PLAN", grupos)).toBeLessThan(AVISO);
  });

  it("violación inyectada: con el doble de grupos de hoy y algo más, se pasa del aviso", () => {
    const hoy = JSON.parse(gruposDelPlanCompleto()) as unknown[];
    const inflado = JSON.stringify([...hoy, ...hoy]);
    expect(ocupa("GRUPOS_DEL_PLAN", inflado)).toBeGreaterThan(AVISO);
  });
});
