import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * `reintento-por-runner-caido.yml` reintenta el CI UNA vez cuando un job fallido se cayó por el runner. Esta prueba fija que no pueda volverse un reintento ciego: solo con el intento 1 (nunca el 2 o más), solo si
 * TODOS los jobs fallidos propios (menos el Gate) tienen uno de los dos mensajes del runner, con `gh run rerun --failed` y no la corrida entera, sin checkout (no ejecuta nada del pull request), con permisos mínimos
 * (`actions: write` y `checks: read`) y sin secretos. Previene: reintentar una prueba que falló de verdad (la falla se esconde y se paga dos veces) o encadenar reintentos sin tope. LÍMITE: lee el texto del archivo; que
 * GitHub entregue las anotaciones con esos mensajes lo ve la primera caída real. Solo él y `aviso-de-nocturna-roja.yml` tienen la excepción de zizmor `dangerous-triggers`.
 */
const RAIZ = join(import.meta.dirname, "../..");
const REAL = readFileSync(join(RAIZ, ".github/workflows/reintento-por-runner-caido.yml"), "utf8");
const OTROS = ["ci.yml", "gate-rapido.yml", "compat-con-main.yml", "codeql.yml", "migrar.yml"];

/** Lo que está mal en el texto del workflow (vacío = cumple). */
function problemas(texto: string): string[] {
  const salida: string[] = [];
  const sinComentarios = texto
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("#"))
    .join("\n");
  if (
    !/workflow_run: # zizmor: ignore\[dangerous-triggers\]\n {4}workflows: \[CI\]\n {4}types: \[completed\]/.test(
      texto,
    )
  ) {
    salida.push("el disparador tiene que ser workflow_run del CI, completed");
  }
  if (!/^permissions: \{\}$/m.test(sinComentarios))
    salida.push("el workflow tiene que declarar `permissions: {}`");
  if (!/permissions:\n {6}actions: write\n {6}checks: read\n/.test(sinComentarios)) {
    salida.push("el job tiene que tener solo `actions: write` y `checks: read`");
  }
  if ((sinComentarios.match(/: write$/gm) ?? []).length !== 1)
    salida.push("hay más de un permiso de escritura");
  if (/actions\/checkout|uses:/.test(sinComentarios))
    salida.push("hace checkout o usa otra acción: no puede ejecutar nada del pull request");
  if (/secrets\./.test(sinComentarios)) salida.push("usa secretos");
  if (
    !sinComentarios.includes("github.event.workflow_run.conclusion == 'failure'") ||
    !sinComentarios.includes("github.event.workflow_run.run_attempt == 1")
  ) {
    salida.push("el job tiene que correr solo con el CI fallido y en su intento 1");
  }
  if (!sinComentarios.includes('if [ "${INTENTO}" != "1" ]'))
    salida.push("falta la defensa de no reintentar a partir del intento 2");
  if (!sinComentarios.includes('.name != "Gate"'))
    salida.push("tiene que ignorar el Gate (falla como consecuencia, no por el runner)");
  if (
    !sinComentarios.includes("The hosted runner lost communication") ||
    !sinComentarios.includes("received a shutdown signal")
  ) {
    salida.push("tiene que buscar los dos mensajes del runner");
  }
  if (!sinComentarios.includes("if ! grep -qF") || !sinComentarios.includes("exit 0")) {
    salida.push("un job fallido sin esos mensajes tiene que cortar el reintento");
  }
  for (const mensaje of [
    "Connection timed out",
    "Temporary failure in name resolution",
    "TLS handshake timeout",
  ]) {
    if (!sinComentarios.includes(mensaje)) salida.push(`tiene que buscar «${mensaje}»`);
  }
  if (
    !sinComentarios.includes(
      "grep -qvE '^(Set up job|Initialize containers|Run actions/|Run npm ci|Chromium de Playwright)'",
    )
  )
    salida.push(
      "la red solo cuenta si fallaron pasos de preparación (nunca uno que corre pruebas)",
    );
  if (!sinComentarios.includes('[ -z "${pasos}" ]'))
    salida.push("sin pasos fallidos identificados no se reintenta");
  if (!sinComentarios.includes("set -euo pipefail"))
    salida.push("sin `set -euo pipefail` un curl caído dejaría el log vacío dentro del pipeline");
  if (/gh api[^\n]*\/logs/.test(sinComentarios))
    salida.push("el log del job no se lee con `gh api`: rechaza los escapes de terminal");
  if (
    !/curl [^|]*\/actions\/jobs\/\$\{job\}\/logs"[^|]*\| tr -d '\\033'/.test(
      sinComentarios.replaceAll("\\\n", ""),
    )
  )
    salida.push("el log del job se lee con curl y sin escapes (`tr -d`)");
  if (!sinComentarios.includes("--jq '.[].message | @json'"))
    salida.push("las anotaciones se leen escapadas (`@json`)");
  if (!/gh run rerun "\$\{CORRIDA\}" --failed --repo/.test(sinComentarios))
    salida.push("tiene que reintentar solo lo fallido (`gh run rerun --failed`)");
  if ((sinComentarios.match(/gh run rerun/g) ?? []).length !== 1)
    salida.push("tiene que haber un único reintento");
  return salida;
}

describe("reintento-por-runner-caido.yml", () => {
  it("el archivo real cumple", () => {
    expect(problemas(REAL)).toEqual([]);
  });

  it("los demás workflows principales no tienen la excepción de zizmor dangerous-triggers", () => {
    for (const otro of OTROS) {
      const texto = readFileSync(join(RAIZ, ".github/workflows", otro), "utf8");
      expect(texto, otro).not.toContain("zizmor: ignore");
      expect(texto, otro).not.toMatch(/^\s*workflow_run:/m);
    }
  });

  describe("violaciones inyectadas", () => {
    const caso = (nombre: string, cambio: (t: string) => string, esperado: string) =>
      it(nombre, () => {
        const roto = cambio(REAL);
        expect(roto).not.toBe(REAL);
        expect(problemas(roto).join("\n")).toContain(esperado);
      });

    caso(
      "reintenta aunque el intento sea el 2 o más",
      (t) => t.replace(" && github.event.workflow_run.run_attempt == 1", ""),
      "intento 1",
    );
    caso(
      "sin la defensa del intento dentro del script",
      (t) => t.replace('if [ "${INTENTO}" != "1" ]', "if false"),
      "intento 2",
    );
    caso(
      "reintenta la corrida entera, no solo lo fallido",
      (t) => t.replace('"${CORRIDA}" --failed', '"${CORRIDA}"'),
      "gh run rerun --failed",
    );
    caso(
      "reintenta aunque un job fallido no tenga los mensajes del runner",
      (t) => t.replace("if ! grep -qF", "if grep -qF"),
      "cortar el reintento",
    );
    caso(
      "cuenta el Gate como un job fallido propio (nunca habría reintento)",
      (t) => t.replace(' and .name != "Gate"', ""),
      "ignorar el Gate",
    );
    caso(
      "reintenta por un mensaje de red aunque haya fallado un paso que corre pruebas",
      (t) =>
        t
          .replace("|Chromium de Playwright)'", "|Chromium de Playwright|Run npm test)'")
          .replace("grep -qvE '^(", "grep -qvE '^(Run npm test|"),
      "pasos de preparación",
    );
    caso(
      "deja de mirar uno de los mensajes de red",
      (t) => t.replaceAll("TLS handshake timeout", "otro"),
      "TLS handshake timeout",
    );
    caso(
      "reintenta sin saber qué paso falló",
      (t) => t.replace('[ -z "${pasos}" ] || ', ""),
      "sin pasos fallidos",
    );
    caso(
      "sin uno de los dos mensajes",
      (t) => t.replaceAll("The hosted runner lost communication", "otro mensaje"),
      "dos mensajes",
    );
    caso(
      "lee el log con gh api (rechaza los escapes de terminal)",
      (t) =>
        t.replace(
          /curl --fail[\s\S]*?\/logs" \| tr -d '\\033'/,
          'gh api "repos/${REPOSITORIO}/actions/jobs/${job}/logs"',
        ),
      "no se lee con `gh api`",
    );
    caso(
      "sin pipefail: un curl caído no corta el script",
      (t) => t.replace("set -euo pipefail", "set -eu"),
      "pipefail",
    );
    caso(
      "lee el log con curl pero sin sacar los escapes",
      (t) => t.replace(" | tr -d '\\033'", ""),
      "sin escapes",
    );
    caso("lee las anotaciones sin escapar", (t) => t.replace(" | @json", ""), "escapadas");
    caso(
      "hace checkout del código del pull request",
      (t) =>
        t.replace(
          "    steps:\n",
          "    steps:\n      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1\n",
        ),
      "checkout",
    );
    caso(
      "permisos de más",
      (t) => t.replace("      checks: read\n", "      checks: read\n      contents: write\n"),
      "más de un permiso de escritura",
    );
    caso(
      "un secreto",
      (t) => t.replace("${{ github.token }}", "${{ secrets.TOKEN }}"),
      "usa secretos",
    );
    caso(
      "dispara con cualquier workflow",
      (t) => t.replace("workflows: [CI]", "workflows: [CI, CodeQL]"),
      "workflow_run del CI",
    );
  });
});
