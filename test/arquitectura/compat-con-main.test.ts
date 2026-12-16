import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** La imagen de Postgres del CI: copia pública de Amazon fijada por digest (ver la nota en `ci.yml`). */
const IMAGEN_DE_POSTGRES =
  "public.ecr.aws/docker/library/postgres@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328";

/**
 * `compat-con-main.yml` publica el estado «compat-con-main» de cada pull request sobre el resultado de su merge con la `main` de hoy. Esta prueba fija lo que no puede perder para ser seguro y útil:
 *  - SEPARACIÓN DE PRIVILEGIOS (hallazgo de seguridad de #698, 01/12/2026): el job que corre el código del pull request (`verificar`) tiene solo `contents: read`, sin `GH_TOKEN` y sin caché de npm; el estado lo publica OTRO job
 *    (`publicar`) sin checkout ni nada del pull request, con `statuses: write` y `actions: read`. Previene: que un pull request (incluso de un fork) lea el token desde un script de instalación o una prueba y falsifique estados (incluso
 *    de un check requerido con otro nombre) o envenene el caché de `main`;
 *  - los dos disparadores (push a `main` y el pull request, para que un pull request nuevo tenga el estado), ningún secreto ni `pull_request_target`, el checkout del merge sin credenciales guardadas, que corra lo rápido de arquitectura con el
 *    Postgres que pide el `globalSetup` de vitest, que publique verde Y rojo (y nada si la pieza se canceló) y que los borradores no gasten una verificación.
 * LÍMITE: lee el texto del archivo (no hay un lector de YAML entre las dependencias); `zizmor` (job «flujos» del CI) revisa el resto. Cada propiedad trae su violación inyectada.
 */
const ARCHIVO = join(import.meta.dirname, "../../.github/workflows/compat-con-main.yml");
const REAL = readFileSync(ARCHIVO, "utf8");

/** El texto de un job (de `  <id>:` hasta el próximo job o el final), sin líneas de comentario. */
function job(texto: string, id: string, siguiente?: string): string {
  const desde = texto.indexOf(`\n  ${id}:\n`);
  const hasta = siguiente === undefined ? texto.length : texto.indexOf(`\n  ${siguiente}:\n`);
  if (desde < 0) return "";
  return texto
    .slice(desde, hasta < 0 ? texto.length : hasta)
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("#"))
    .join("\n");
}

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

  // El job que corre el código del pull request: solo lectura, sin token, sin caché.
  const verificar = job(texto, "verificar", "publicar");
  if (!/permissions:\n {6}contents: read\n {4}(?:services|env|steps):/.test(verificar)) {
    salida.push(
      "`verificar` (corre código del pull request) tiene que tener SOLO `contents: read`",
    );
  }
  if (/GH_TOKEN|github\.token|statuses/.test(verificar)) {
    salida.push(
      "`verificar` (corre código del pull request) no puede tener el token ni `statuses`",
    );
  }
  if (/cache:/.test(verificar)) {
    salida.push("`verificar` (corre código del pull request) no puede usar el caché de npm");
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
    !verificar.includes(`image: ${IMAGEN_DE_POSTGRES}`) ||
    !verificar.includes("PRUEBAS_DATABASE_URL: postgres://postgres@localhost:5432/postgres")
  ) {
    salida.push(
      "el job tiene que tener el Postgres de la suite (el globalSetup de vitest lo necesita) y PRUEBAS_DATABASE_URL",
    );
  }
  if (
    !verificar.includes("- run: npm run arquitectura") ||
    !verificar.includes("- run: npx vitest run --project node test/arquitectura")
  ) {
    salida.push("tiene que correr `npm run arquitectura` y las pruebas de test/arquitectura");
  }

  // El job que publica: sin código del pull request, solo la API.
  const publicar = job(texto, "publicar");
  if (!/permissions:\n {6}actions: read\n {6}statuses: write\n {4}steps:/.test(publicar)) {
    salida.push("`publicar` tiene que tener solo `actions: read` y `statuses: write`");
  }
  if (/^\s*(?:- )?uses:|\b(?:npm|npx|node) /m.test(publicar)) {
    salida.push("`publicar` no puede hacer checkout ni correr nada del pull request");
  }
  if (!/needs: \[listar, verificar\]/.test(publicar) || !publicar.includes("!cancelled()")) {
    salida.push(
      "`publicar` tiene que esperar a `verificar` y correr aunque falle (pero no si se canceló)",
    );
  }
  if (
    !publicar.includes(".conclusion") ||
    !/success\) estado=success/.test(publicar) ||
    !/failure\) estado=failure/.test(publicar)
  ) {
    salida.push(
      "`publicar` tiene que leer cómo terminó cada pieza y publicar verde (success) y rojo (failure)",
    );
  }
  if (!/\*\) .*continue ;;/.test(publicar)) {
    salida.push(
      "`publicar` no tiene que publicar nada si la pieza se canceló o no tiene resultado",
    );
  }
  if ((publicar.match(/context=compat-con-main/g) ?? []).length !== 1) {
    salida.push("el estado tiene que llevar el contexto compat-con-main");
  }
  if (
    !sinComentarios.includes('select(.draft == false and .user.login != "dependabot[bot]")') ||
    !sinComentarios.includes('"${BORRADOR}" = "true"')
  ) {
    salida.push(
      "los borradores y los de dependabot no se verifican en el listado (ni los borradores en el pull request)",
    );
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
      (t) => t.replace("GH_TOKEN: ${{ github.token }}", "GH_TOKEN: ${{ secrets.TOKEN }}"),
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
      "`verificar` (que corre código del pull request) con `statuses: write`",
      (t) =>
        t.replace(
          "    permissions:\n      contents: read\n    # Las pruebas",
          "    permissions:\n      contents: read\n      statuses: write\n    # Las pruebas",
        ),
      "SOLO `contents: read`",
    );
    caso(
      "`verificar` con el token en el entorno (lo leería un script de instalación)",
      (t) =>
        t.replace(
          "    env:\n      PRUEBAS_DATABASE_URL:",
          "    env:\n      GH_TOKEN: ${{ github.token }}\n      PRUEBAS_DATABASE_URL:",
        ),
      "no puede tener el token",
    );
    caso(
      "`verificar` con el caché de npm compartido (se podría envenenar el de main)",
      (t) =>
        t.replace(
          "          node-version: 24\n      - run: npm ci",
          "          node-version: 24\n          cache: npm\n      - run: npm ci",
        ),
      "no puede usar el caché de npm",
    );
    caso(
      "`publicar` con checkout (ejecutaría algo del pull request junto al token)",
      (t) =>
        t.replace(
          "    steps:\n      - name: Publicar el estado",
          "    steps:\n      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1\n      - name: Publicar el estado",
        ),
      "no puede hacer checkout",
    );
    caso(
      "`publicar` con `contents: write` de más",
      (t) =>
        t.replace(
          "      actions: read\n      statuses: write\n",
          "      actions: read\n      statuses: write\n      contents: read\n",
        ),
      "solo `actions: read` y `statuses: write`",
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
      "sin correr las pruebas de arquitectura",
      (t) => t.replace("      - run: npx vitest run --project node test/arquitectura\n", ""),
      "test/arquitectura",
    );
    caso(
      "sin el Postgres que necesita el globalSetup de la suite (falló así en el primer intento, 01/12/2026)",
      (t) => t.replace(`image: ${IMAGEN_DE_POSTGRES}`, "image: postgres:17"),
      "Postgres de la suite",
    );
    caso(
      "solo publica verde (un choque no se vería)",
      (t) => t.replace("failure) estado=failure", "failure) estado=pending"),
      "verde (success) y rojo (failure)",
    );
    caso(
      "publica también si la pieza se canceló",
      (t) => t.replace("continue ;;", "estado=failure ;;"),
      "no tiene que publicar nada si la pieza se canceló",
    );
    caso(
      "`publicar` no espera a `verificar`",
      (t) => t.replace("needs: [listar, verificar]", "needs: [listar]"),
      "tiene que esperar a `verificar`",
    );
    caso(
      "verifica también los borradores",
      (t) => t.replace('select(.draft == false and .user.login != "dependabot[bot]") | ', ""),
      "borradores",
    );
    caso(
      "en el push a main verifica también los pull requests de dependabot",
      (t) => t.replace(' and .user.login != "dependabot[bot]"', ""),
      "borradores",
    );
  });
});
