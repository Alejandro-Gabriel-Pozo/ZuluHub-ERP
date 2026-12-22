import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/**
 * `aviso-de-nocturna-roja.yml` avisa con un issue cuando la corrida nocturna de `main` no termina en verde (DEC-CI-006). Previene: que la nocturna, que respalda lo que un PR recorta, falle en silencio;
 * que el aviso se duplique; o que el workflow (disparado por `workflow_run`, con escritura) gane permisos, ejecute código o interpole texto externo en el script. Además del texto, corre el script con un
 * `gh` falso. LÍMITE: no prueba la API real de GitHub ni que el dueño reciba la notificación; lo confirma el primer aviso real.
 */
const RAIZ = join(import.meta.dirname, "../..");
const ARCHIVO = join(RAIZ, ".github/workflows/aviso-de-nocturna-roja.yml");
const REAL = readFileSync(ARCHIVO, "utf8");
const TITULO = "La corrida nocturna de main falló";

function guion(texto: string): string {
  const despues = texto.split("\n        run: |\n")[1] ?? "";
  return despues.replace(/^ {10}/gm, "");
}

/** Lo que está mal en el texto del workflow (vacío = cumple). */
function problemas(texto: string): string[] {
  const salida: string[] = [];
  const limpio = texto
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("#"))
    .join("\n");
  const exigir = (cumple: boolean, falla: string) => {
    if (!cumple) salida.push(falla);
  };
  exigir(
    /^on:\n(?: {2}#[^\n]*\n)* {2}workflow_run: # zizmor: ignore\[dangerous-triggers\]\n {4}workflows: \[CI\]\n {4}types: \[completed\]\n\npermissions/m.test(
      texto,
    ),
    "el único disparador es workflow_run del CI, completed",
  );
  exigir(/^permissions: \{\}$/m.test(limpio), "el workflow tiene que declarar `permissions: {}`");
  exigir(
    /\n {4}permissions:\n {6}actions: read\n {6}issues: write\n {4}steps:\n/.test(limpio) &&
      (limpio.match(/: write\b/g) ?? []).length === 1,
    "el job tiene que tener solo `actions: read` e `issues: write`",
  );
  exigir(!/uses:/.test(limpio), "usa una acción o hace checkout");
  exigir(!/secrets\./.test(limpio), "usa secretos");
  for (const condicion of [
    "github.event.workflow_run.event == 'schedule' &&",
    "github.event.workflow_run.head_branch == 'main' &&",
    "github.event.workflow_run.head_repository.full_name == github.repository &&",
    "github.event.workflow_run.conclusion != 'success'",
  ]) {
    exigir(limpio.includes(condicion), `falta la condición ${condicion}`);
  }
  exigir(
    /concurrency:\n {6}group: aviso-de-nocturna-roja\n {6}cancel-in-progress: false\n/.test(limpio),
    "sin concurrencia propia que no cancele",
  );
  exigir(!guion(limpio).includes("${{"), "interpola una expresión dentro del script");
  exigir(limpio.includes("DUENO: ${{ github.repository_owner }}"), "el dueño no se escribe a mano");
  exigir(limpio.includes("creator=github-actions%5Bbot%5D"), "sin filtro de autor del issue");
  exigir(limpio.includes(`TITULO: ${TITULO}\n`), "cambió el título fijo");
  exigir(limpio.includes("set -euo pipefail"), "sin `set -euo pipefail`");
  exigir(!/\/logs\b/.test(limpio), "lee logs");
  return salida;
}

/** `gh api` falso: guarda los issues en un JSON y aplica el `--jq` real. */
const GH_FALSO = `#!/usr/bin/env node
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const args = process.argv.slice(2);
const estado = JSON.parse(fs.readFileSync(process.env.ESTADO, "utf8"));
const ruta = args.find((a) => a.startsWith("repos/"));
const jq = args[args.indexOf("--jq") + 1];
const campos = Object.fromEntries(
  args.flatMap((a, i) => (a === "-f" ? [[args[i + 1].split("=")[0], args[i + 1].slice(args[i + 1].indexOf("=") + 1)]] : [])),
);
if (estado.falla && ruta.includes(estado.falla)) process.exit(1);
const bot = { login: "github-actions[bot]" };
const numero = Number(/issues\\/(\\d+)/.exec(ruta)?.[1]);
const issue = estado.issues.find((i) => i.number === numero);
let respuesta;
if (args.includes("POST")) {
  if (issue) issue.comentarios.push({ user: bot, body: campos.body });
  else estado.issues.push({ number: estado.issues.length + 1, state: "open", title: campos.title, body: campos.body, user: bot, asignado: campos["assignees[]"], comentarios: [] });
  fs.writeFileSync(process.env.ESTADO, JSON.stringify(estado));
  respuesta = { html_url: "x" };
} else if (ruta.includes("/actions/runs/")) respuesta = { jobs: estado.jobs };
else if (ruta.includes("/comments")) respuesta = issue.comentarios;
else if (issue) respuesta = issue;
else respuesta = estado.issues.filter((i) => i.state === "open" && i.user.login === bot.login);
process.stdout.write(execFileSync("jq", ["-r", jq], { input: JSON.stringify(respuesta) }));
`;

interface Issue {
  number: number;
  state: string;
  title: string;
  body: string;
  user: { login: string };
  asignado?: string;
  comentarios: { user: { login: string }; body: string }[];
}

describe("aviso-de-nocturna-roja.yml", () => {
  it("el archivo real cumple", () => {
    expect(problemas(REAL)).toEqual([]);
  });

  describe("violaciones inyectadas", () => {
    it("el workflow sin el aviso (vacío) falla", () => {
      expect(problemas("name: Aviso\n").length).toBeGreaterThan(5);
    });

    it.each([
      [
        "otro disparador",
        "types: [completed]",
        "types: [completed]\n  pull_request_target:",
        "disparador",
      ],
      [
        "permiso de más",
        "      issues: write\n",
        "      issues: write\n      contents: write\n",
        "solo `actions: read`",
      ],
      [
        "permisos abiertos a nivel workflow",
        "permissions: {}",
        "permissions: write-all",
        "permissions: {}",
      ],
      ["checkout", "    steps:\n", "    steps:\n      - uses: actions/checkout@v7\n", "checkout"],
      ["un secreto", "${{ github.token }}", "${{ secrets.TOKEN }}", "usa secretos"],
      ["sin filtro de schedule", "event == 'schedule' &&", "event != '' &&", "falta la condición"],
      [
        "sin filtro de main",
        "head_branch == 'main' &&",
        "head_branch != '' &&",
        "falta la condición",
      ],
      [
        "solo avisa con failure",
        "conclusion != 'success'",
        "conclusion == 'failure'",
        "falta la condición",
      ],
      [
        "cancela el aviso anterior",
        "cancel-in-progress: false",
        "cancel-in-progress: true",
        "concurrencia",
      ],
      [
        "dato de la corrida dentro del script",
        'marca="<!-- corrida:${CORRIDA} -->"',
        'marca="${{ github.event.workflow_run.display_title }}"',
        "interpola",
      ],
      ["dueño escrito a mano", "${{ github.repository_owner }}", "alguien", "a mano"],
      ["cualquier autor", "&creator=github-actions%5Bbot%5D", "", "filtro de autor"],
    ])("%s", (_nombre, de, a, esperado) => {
      const roto = REAL.replace(de, a);
      expect(roto).not.toBe(REAL);
      expect(problemas(roto).join("\n")).toContain(esperado);
    });
  });

  describe("el script, con un gh falso", () => {
    let dir = "";
    const estado = () => join(dir, "estado.json");
    const issues = (): Issue[] =>
      (JSON.parse(readFileSync(estado(), "utf8")) as { issues: Issue[] }).issues;
    const preparar = (cambios: { issues?: Issue[]; falla?: string } = {}) => {
      const jobs = [
        { name: "Mutación (dinero)", conclusion: "failure" },
        { name: "Estático", conclusion: "success" },
        { name: "Dependencias", conclusion: "skipped" },
      ];
      writeFileSync(estado(), JSON.stringify({ issues: [], jobs, ...cambios }));
    };
    const correr = (corrida: string) =>
      execFileSync("bash", ["-c", guion(REAL)], {
        stdio: "pipe",
        env: {
          ...process.env,
          PATH: `${dir}:${process.env["PATH"] ?? ""}`,
          ESTADO: estado(),
          REPOSITORIO: "o/r",
          DUENO: "o",
          TITULO,
          CORRIDA: corrida,
          ENLACE: `https://ejemplo/${corrida}`,
          FECHA: "2026-12-21T15:22:06Z",
          COMMIT: "abc123",
          CONCLUSION: "failure",
        },
      });

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), "aviso-"));
      writeFileSync(join(dir, "gh"), GH_FALSO);
      chmodSync(join(dir, "gh"), 0o755);
      preparar();
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it("la primera falla abre un issue, asignado, con los jobs rojos y solo esos", () => {
      correr("11");
      const [issue] = issues();
      expect(issue?.title).toBe(TITULO);
      expect(issue?.asignado).toBe("o");
      expect(issue?.body).toContain("@o ");
      expect(issue?.body).toContain("https://ejemplo/11");
      expect(issue?.body).toContain("- `Mutación (dinero)` (failure)");
      expect(issue?.body).not.toContain("Estático");
      expect(issue?.body).not.toContain("Dependencias");
    });

    it("idempotencia: la misma corrida dos veces no suma nada; otra corrida comenta una vez", () => {
      correr("11");
      correr("11");
      correr("12");
      correr("12");
      expect(issues()).toHaveLength(1);
      expect(issues()[0]?.comentarios).toHaveLength(1);
      expect(issues()[0]?.comentarios[0]?.body).toContain("corrida:12 ");
    });

    it("un issue cerrado o ajeno con el mismo título no tapa el aviso", () => {
      const base = { title: TITULO, body: "<!-- corrida:11 -->", comentarios: [] };
      preparar({
        issues: [
          { ...base, number: 1, state: "closed", user: { login: "github-actions[bot]" } },
          { ...base, number: 2, state: "open", user: { login: "cualquiera" } },
        ],
      });
      correr("11");
      expect(issues()).toHaveLength(3);
    });

    it("si no se pueden listar los jobs, avisa igual", () => {
      preparar({ falla: "/actions/runs/" });
      correr("11");
      expect(issues()[0]?.body).toContain("no se pudo leer la lista de jobs");
    });

    it("si no se pueden listar los issues, el job queda rojo y no crea a ciegas", () => {
      preparar({ falla: "creator=" });
      expect(() => correr("11")).toThrow();
      expect(issues()).toHaveLength(0);
    });
  });
});
