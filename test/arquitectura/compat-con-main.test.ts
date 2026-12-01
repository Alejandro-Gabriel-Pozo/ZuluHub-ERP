import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * `compat-con-main.yml` publica el estado «compat-con-main» de cada pull request sobre el resultado de su merge con la `main` de hoy. Esta prueba fija lo que no puede perder para ser seguro y útil:
 * los dos disparadores (push a `main` y el pull request, para que un pull request nuevo tenga el estado), los permisos mínimos (nada a nivel del workflow; `statuses: write` solo en el job que publica), ningún
 * secreto ni `pull_request_target`, el checkout del merge sin credenciales guardadas, que corra lo rápido de arquitectura, que publique verde Y rojo, y que los borradores no gasten una verificación.
 * Previene: un estado requerido que nunca llega (un pull request nuevo bloqueado para siempre), un token con más permisos de los necesarios en un workflow que ejecuta código del pull request, y un estado verde
 * publicado sin haber corrido nada. LÍMITE: lee el texto del archivo (no hay un lector de YAML entre las dependencias); `zizmor` (job «flujos» del CI) revisa el resto. Cada propiedad trae su violación inyectada.
 */
const ARCHIVO = join(import.meta.dirname, "../../.github/workflows/compat-con-main.yml");
const REAL = readFileSync(ARCHIVO, "utf8");

/** Lo que está mal en el texto de `compat-con-main.yml` (vacío = cumple). */
function problemas(texto: string): string[] {
  const salida: string[] = [];
  const sinComentarios = texto
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("#"))
    .join("\n");
  if (
    !/^on:\n {2}push:\n {4}branches: \[main\]\n {2}pull_request:\n {4}types: \[opened, synchronize, reopened, ready_for_review\]\n/m.test(
      sinComentarios,
    )
  ) {
    salida.push(
      "los disparadores tienen que ser push a main y pull_request (opened, synchronize, reopened, ready_for_review)",
    );
  }
  if (/pull_request_target/.test(sinComentarios)) salida.push("usa pull_request_target");
  if (/secrets\./.test(sinComentarios)) salida.push("usa secretos");
  if (!/^permissions: \{\}$/m.test(sinComentarios)) {
    salida.push("el workflow tiene que declarar `permissions: {}` (los permisos van por job)");
  }
  const escrituras = [...sinComentarios.matchAll(/^ +([a-z-]+): write$/gm)].map((m) => m[1]);
  if (JSON.stringify(escrituras) !== JSON.stringify(["statuses"])) {
    salida.push(
      `el único permiso de escritura tiene que ser statuses (hay: ${escrituras.join(", ") || "ninguno"})`,
    );
  }
  const verificar = sinComentarios.slice(sinComentarios.indexOf("\n  verificar:\n"));
  if (!/permissions:\n {6}contents: read\n {6}statuses: write\n/.test(verificar)) {
    salida.push("el job que publica tiene que tener solo `contents: read` y `statuses: write`");
  }
  if (
    !/ref: refs\/pull\/\$\{\{ matrix\.pr\.n \}\}\/merge\n {10}persist-credentials: false/.test(
      verificar,
    )
  ) {
    salida.push(
      "el checkout tiene que ser el merge del pull request (refs/pull/<n>/merge) con persist-credentials: false",
    );
  }
  if (
    !verificar.includes("image: postgres:18") ||
    !verificar.includes("PRUEBAS_DATABASE_URL: postgres://postgres@localhost:5432/postgres")
  ) {
    salida.push(
      "el job tiene que tener el Postgres de la suite (el globalSetup de vitest lo necesita) y PRUEBAS_DATABASE_URL",
    );
  }
  if (
    !verificar.includes("- run: npm run arquitectura") ||
    !verificar.includes("test/arquitectura")
  ) {
    salida.push("tiene que correr `npm run arquitectura` y las pruebas de test/arquitectura");
  }
  if (
    !/if: success\(\)[\s\S]*state=success[\s\S]*if: failure\(\)[\s\S]*state=failure/.test(verificar)
  ) {
    salida.push("tiene que publicar el estado verde con success() y el rojo con failure()");
  }
  if ((verificar.match(/context=compat-con-main/g) ?? []).length !== 2) {
    salida.push("los dos estados tienen que llevar el contexto compat-con-main");
  }
  if (
    !sinComentarios.includes("select(.draft == false)") ||
    !sinComentarios.includes('"${BORRADOR}" = "true"')
  ) {
    salida.push("los borradores no se verifican (ni en el listado ni en el pull request)");
  }
  return salida;
}

describe("compat-con-main.yml", () => {
  it("el archivo real cumple", () => {
    expect(problemas(REAL)).toEqual([]);
  });

  describe("violaciones inyectadas", () => {
    const caso = (nombre: string, cambio: (t: string) => string, esperado: string) =>
      it(nombre, () => {
        const roto = cambio(REAL);
        expect(roto).not.toBe(REAL);
        expect(problemas(roto).join("\n")).toContain(esperado);
      });

    caso(
      "sin el disparador de pull request (un pull request nuevo no tendría el estado)",
      (t) =>
        t.replace(
          "  pull_request:\n    types: [opened, synchronize, reopened, ready_for_review]\n",
          "",
        ),
      "los disparadores",
    );
    caso(
      "pull_request_target (corre código ajeno con permisos de escritura)",
      (t) => t.replace("  pull_request:\n", "  pull_request_target:\n"),
      "usa pull_request_target",
    );
    caso(
      "un secreto",
      (t) =>
        t.replace(
          "GH_TOKEN: ${{ github.token }}\n      REPOSITORIO",
          "GH_TOKEN: ${{ secrets.TOKEN }}\n      REPOSITORIO",
        ),
      "usa secretos",
    );
    caso(
      "permisos a nivel del workflow",
      (t) => t.replace("permissions: {}", "permissions:\n  contents: read"),
      "permissions: {}",
    );
    caso(
      "un permiso de escritura de más",
      (t) => t.replace("      statuses: write\n", "      statuses: write\n      contents: write\n"),
      "el único permiso de escritura",
    );
    caso(
      "el job que publica con checks: write de más",
      (t) =>
        t.replace(
          "      contents: read\n      statuses: write",
          "      checks: write\n      statuses: write",
        ),
      "contents: read",
    );
    caso(
      "checkout con credenciales guardadas",
      (t) =>
        t.replace(
          "          persist-credentials: false\n      - uses: actions/setup-node",
          "      - uses: actions/setup-node",
        ),
      "persist-credentials: false",
    );
    caso(
      "sin el Postgres que necesita el globalSetup de la suite (falló así en el primer intento, 01/12/2026)",
      (t) => t.replace("image: postgres:18", "image: postgres:17"),
      "Postgres de la suite",
    );
    caso(
      "sin correr las pruebas de arquitectura",
      (t) => t.replace("      - run: npx vitest run --project node test/arquitectura\n", ""),
      "test/arquitectura",
    );
    caso(
      "solo publica verde (un choque no se vería)",
      (t) => t.replace("state=failure", "state=pending"),
      "failure()",
    );
    caso(
      "un estado sin su contexto",
      (t) => t.replace("-f state=failure -f context=compat-con-main", "-f state=failure"),
      "contexto compat-con-main",
    );
    caso(
      "verifica también los borradores",
      (t) => t.replace("select(.draft == false) | ", ""),
      "borradores",
    );
  });
});
