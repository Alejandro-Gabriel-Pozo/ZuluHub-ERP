/**
 * RECOGE los datos del oráculo de la selección (`oraculo-de-seleccion.cjs`): para cada pull request ya mergeado (cada commit de `main` con «(#N)»), el plan actual (A), el plan por símbolo (modos estricto y fino) y el plan sin
 * aristas de tipo puro (C), calculados sobre el árbol de ese commit contra su padre, y las fallas de mutación REALES que tuvo el PR en su CI (anotaciones de los trabajos «Mutación» fallidos). Solo MIDE: no cambia qué corre el CI.
 *
 *     node arquitectura/correr-oraculo.cjs <cuántos PR> <archivo de salida .json> [cuántos procesos] [cuál soy]
 *     (con `ORACULO_SOLO=967,968` solo esos PR: para repetir los que la API de GitHub dejó con error)
 *
 * Necesita `gh` (solo lectura, REST) y el historial de `main` (`git fetch --deepen=N origin main`). Para repartir el trabajo se lanzan varios procesos (`cuántos procesos` y `cuál soy`, desde 0): cada uno toma los PR de su posición. Cada commit se calcula en un `git worktree` aparte (con `node_modules` enlazado) para no tocar el árbol de trabajo.
 * Es solo pegamento de entrada y salida: las decisiones están en `oraculo-de-seleccion.cjs`, que tiene las pruebas.
 */
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const raiz = process.cwd();
const {
  planificar,
  expandir,
  conEnlacesDelGuardian,
  leerArchivosDelGuardian,
} = require("./planificar-mutacion.cjs");
const { cargarLosGrupos } = require("./grupos-de-mutacion.cjs");
const { leerGrafoCrudo, dependenciasDelGrafo } = require("./grafo-de-importaciones.cjs");
const { analizarElCambio, podar } = require("./seleccion-por-simbolo.cjs");
const { aristasDeTipoPuro } = require("./aristas-de-tipo.cjs");

const git = (args, cwd = raiz) =>
  execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
/** `gh api` de solo lectura, con reintentos: la API devuelve 502 de vez en cuando. */
function gh(ruta) {
  for (let intento = 1; ; intento++) {
    try {
      return JSON.parse(
        execFileSync("gh", ["api", ruta], {
          encoding: "utf8",
          maxBuffer: 64 * 1024 * 1024,
          stdio: ["ignore", "pipe", "pipe"],
        }),
      );
    } catch (error) {
      if (intento === 4) throw error;
      execFileSync("sleep", [String(intento * 3)]);
    }
  }
}
/** `gh api` completa `{owner}/{repo}` con el repositorio del directorio actual. */
const repo = "{owner}/{repo}";
const leerEn = (sha, archivo) => {
  try {
    return git(["show", `${sha}:${archivo}`]);
  } catch {
    return null;
  }
};

/** Los planes de un cambio (`sha` contra `base`), sobre el árbol de `sha`. */
function planes(sha, base) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oraculo-"));
  git(["worktree", "add", "--detach", "-f", dir, sha]);
  try {
    fs.symlinkSync(path.join(raiz, "node_modules"), path.join(dir, "node_modules"));
    const cambios = git(["diff", "--name-only", "--no-renames", base, sha])
      .split("\n")
      .filter(Boolean);
    const borrados = git(["diff", "--name-only", "--no-renames", "--diff-filter=D", base, sha])
      .split("\n")
      .filter(Boolean);
    const modulos = leerGrafoCrudo(dir);
    const dependencias = conEnlacesDelGuardian(
      dependenciasDelGrafo(modulos),
      leerArchivosDelGuardian(dir),
    );
    const grupos = cargarLosGrupos(dir).grupos.map((g) => ({
      ...g,
      expandidos: expandir(g.archivos, dir),
    }));
    const json = (archivo) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(dir, archivo), "utf8"));
      } catch {
        return undefined;
      }
    };
    const entrada = {
      cambios,
      grupos,
      dependencias,
      borrados,
      ...(json("arquitectura/lecturas-de-apps.json") === undefined
        ? {}
        : { lecturas: json("arquitectura/lecturas-de-apps.json") }),
      ...(json("arquitectura/lecturas-de-datos.json") === undefined
        ? {}
        : { lecturasDeDatos: json("arquitectura/lecturas-de-datos.json") }),
      ...(cambios.includes(".github/workflows/ci.yml")
        ? {
            ci: {
              antes: leerEn(base, ".github/workflows/ci.yml"),
              despues: leerEn(sha, ".github/workflows/ci.yml"),
            },
          }
        : {}),
    };
    const minutos = new Map(grupos.map((g) => [g.grupo, g.minutos ?? 0]));
    const nombres = (plan) => plan.grupos.map((g) => g.grupo);
    const actual = planificar(entrada);
    const leerTexto = (a) =>
      cambios.includes(a)
        ? leerEn(sha, a)
        : (() => {
            try {
              return fs.readFileSync(path.join(dir, a), "utf8");
            } catch {
              return null;
            }
          })();
    const { resultados } = analizarElCambio({
      cambios,
      dependencias,
      modulos,
      leerTexto,
      leerBase: (a) => leerEn(base, a),
    });
    const tipo = podar(dependencias, aristasDeTipoPuro(modulos, leerTexto));
    const conTipo = (deps) => podar(deps, aristasDeTipoPuro(modulos, leerTexto));
    return {
      cambios: cambios.length,
      completo: actual.completo,
      minutos: Object.fromEntries(minutos),
      actual: nombres(actual),
      estricto: nombres(planificar({ ...entrada, dependencias: resultados.estricto.dependencias })),
      fino: nombres(planificar({ ...entrada, dependencias: resultados.fino.dependencias })),
      tipo: nombres(planificar({ ...entrada, dependencias: tipo })),
      finoYTipo: nombres(
        planificar({ ...entrada, dependencias: conTipo(resultados.fino.dependencias) }),
      ),
    };
  } finally {
    git(["worktree", "remove", "--force", dir]);
  }
}

/** Las fallas de mutación de las corridas del CI de un PR: `{ sha, grupos }` por corrida con algún trabajo «Mutación» fallido. */
function fallasDelPR(numero) {
  const pr = gh(`repos/${repo}/pulls/${numero}`);
  const corridas = gh(
    `repos/${repo}/actions/workflows/ci.yml/runs?branch=${encodeURIComponent(pr.head.ref)}&event=pull_request&per_page=50`,
  ).workflow_runs;
  const salida = [];
  let ilegibles = 0;
  for (const corrida of corridas) {
    const grupos = [];
    try {
      const trabajos = gh(`repos/${repo}/actions/runs/${corrida.id}/jobs?per_page=100`).jobs.filter(
        (j) => j.conclusion === "failure" && j.name.startsWith("Mutación ("),
      );
      for (const trabajo of trabajos) {
        for (const nota of gh(`repos/${repo}/check-runs/${trabajo.id}/annotations`)) {
          const m = /^El grupo «(.+)» no cumplió el umbral/.exec(nota.message ?? "");
          if (m) grupos.push(m[1]);
        }
      }
    } catch {
      ilegibles += 1; // la API no devolvió esa corrida: se cuenta y el informe lo dice
    }
    if (grupos.length > 0) salida.push({ sha: corrida.head_sha, grupos });
  }
  return { rama: pr.head.ref, corridasConFalla: salida, ilegibles };
}

const [cuantos, destino, procesos = "1", cual = "0"] = process.argv.slice(2);
const commits = git([
  "log",
  "origin/main",
  "--first-parent",
  "--format=%H\t%s",
  "-" + String(Number(cuantos) * 3),
])
  .split("\n")
  .filter(Boolean)
  .map((l) => l.split("\t"))
  .map(([sha, asunto]) => ({ sha, numero: Number((/\(#(\d+)\)$/.exec(asunto) ?? [])[1]), asunto }))
  .filter((c) => Number.isInteger(c.numero))
  .slice(0, Number(cuantos))
  .filter(
    (c) =>
      (process.env["ORACULO_SOLO"] ?? "") === "" ||
      (process.env["ORACULO_SOLO"] ?? "").split(",").includes(String(c.numero)),
  )
  .filter((_, posicion) => posicion % Number(procesos) === Number(cual));
const resultados = [];
for (const c of commits) {
  const registro = { numero: c.numero, sha: c.sha, asunto: c.asunto };
  try {
    registro.final = planes(c.sha, `${c.sha}^1`);
    const { rama, corridasConFalla, ilegibles } = fallasDelPR(c.numero);
    registro.rama = rama;
    registro.corridasIlegibles = ilegibles;
    registro.corridas = [];
    for (const corrida of corridasConFalla) {
      try {
        git(["cat-file", "-e", `${corrida.sha}^{commit}`]);
      } catch {
        try {
          git(["fetch", "-q", "origin", `refs/pull/${c.numero}/head`]);
        } catch {
          /* sin historial del PR */
        }
      }
      try {
        const base = git(["merge-base", corrida.sha, `${c.sha}^1`]).trim();
        registro.corridas.push({
          sha: corrida.sha,
          fallas: corrida.grupos,
          planes: planes(corrida.sha, base),
        });
      } catch (error) {
        registro.corridas.push({
          sha: corrida.sha,
          fallas: corrida.grupos,
          sinPlanes: String(error.message).slice(0, 200),
        });
      }
    }
  } catch (error) {
    registro.error = String(error.message).slice(0, 300);
  }
  resultados.push(registro);
  fs.writeFileSync(destino, JSON.stringify(resultados, null, 1));
  process.stdout.write(
    `${resultados.length}/${commits.length} #${c.numero} ${registro.error === undefined ? "ok" : "ERROR " + registro.error}\n`,
  );
}
process.stdout.write("fin\n");
