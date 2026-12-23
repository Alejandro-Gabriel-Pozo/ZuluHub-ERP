import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * El Postgres de las pruebas del CI (`ci.yml`, `compat-con-main.yml`, `gate-rapido.yml`) sale del espejo de Google, `mirror.gcr.io/library/postgres`, fijado por DIGEST (el mismo de `postgres:18` que ya fijan los workflows de respaldo), y el reinicio del contenedor lo busca con
 * esa misma referencia. Previene: el «429 Too Many Requests» de Docker Hub (auth.docker.io, 16/12/2026) que dejó rojas las 4 pruebas con Postgres y `compat-con-main` de dos PR a la vez, el «Data limit exceeded» de Amazon ECR Public (22/12/2026), y una etiqueta móvil (`postgres:18`) que cambie de contenido sin que nadie lo decida. Cada caso es una violación inyectada.
 */

const RAIZ = join(import.meta.dirname, "../..");
const DEL_CI = ["ci.yml", "compat-con-main.yml", "gate-rapido.yml"];
const REGISTRO = "mirror.gcr.io/library/postgres";
const DIGEST = /^sha256:[0-9a-f]{64}$/;

const leer = (archivo: string): string =>
  readFileSync(join(RAIZ, ".github/workflows", archivo), "utf8");

/** Lo que está mal en el uso de la imagen de Postgres de un workflow (lista vacía = bien). */
function problemas(archivo: string, texto: string, digestEsperado: string): string[] {
  const salida: string[] = [];
  const imagenes = [...texto.matchAll(/^\s*image:\s*(\S*postgres\S*)\s*$/gm)].map(
    (m) => m[1] ?? "",
  );
  const reinicios = [...texto.matchAll(/ancestor=([^"\s]+)"/g)].map((m) => m[1] ?? "");
  if (imagenes.length === 0) salida.push(`${archivo}: no tiene ninguna imagen de Postgres`);
  for (const referencia of [...imagenes, ...reinicios]) {
    const [base = "", digest] = referencia.split("@");
    const nombre = base.split(":")[0];
    if (nombre !== REGISTRO)
      salida.push(
        `${archivo}: «${referencia}» no sale de ${REGISTRO} (Docker Hub y Amazon ECR Public limitan las bajadas)`,
      );
    else if (digest === undefined || !DIGEST.test(digest))
      salida.push(`${archivo}: «${referencia}» no está fijada por digest`);
    else if (digest !== digestEsperado)
      salida.push(`${archivo}: «${referencia}» no usa el digest de los workflows de respaldo`);
  }
  return salida;
}

const digestDeRespaldo = (): string => {
  const m = /POSTGRES_18_DIGEST:\s*"(sha256:[0-9a-f]{64})"/.exec(leer("respaldar-cliente.yml"));
  return m?.[1] ?? "";
};
const IMG = (digest: string) => `${REGISTRO}@${digest}`;
const BUENO = "sha256:" + "a".repeat(64);

describe("el Postgres del CI sale del espejo de Google y va fijado por digest", () => {
  it("los workflows reales usan el espejo de Google con el digest de los workflows de respaldo, en la imagen y en el reinicio", () => {
    const digest = digestDeRespaldo();
    expect(digest).toMatch(DIGEST);
    for (const archivo of DEL_CI)
      expect(problemas(archivo, leer(archivo), digest), archivo).toEqual([]);
    expect(leer("ci.yml").match(/ancestor=/g)?.length).toBe(2);
  });

  it("VIOLACIÓN: la etiqueta de Docker Hub (`postgres:18`) en la imagen o en el reinicio falla", () => {
    expect(problemas("x", "        image: postgres:18\n", BUENO)[0]).toContain("no sale de");
    expect(
      problemas("x", `image: ${IMG(BUENO)}\n docker ps --filter "ancestor=postgres:18"`, BUENO)[0],
    ).toContain("no sale de");
  });

  it("VIOLACIÓN: el espejo con etiqueta móvil o con un digest distinto falla", () => {
    expect(problemas("x", `image: ${REGISTRO}:18\n`, BUENO)[0]).toContain(
      "no está fijada por digest",
    );
    expect(problemas("x", `image: ${IMG("sha256:" + "b".repeat(64))}\n`, BUENO)[0]).toContain(
      "no usa el digest",
    );
    expect(problemas("x", `image: ${REGISTRO}@sha256:corto\n`, BUENO)[0]).toContain(
      "no está fijada por digest",
    );
  });

  it("VIOLACIÓN: un reinicio con otra referencia que la imagen falla, y un workflow sin imagen también", () => {
    const texto = `image: ${IMG(BUENO)}\n docker ps --filter "ancestor=${IMG("sha256:" + "c".repeat(64))}"`;
    expect(problemas("x", texto, BUENO)[0]).toContain("no usa el digest");
    expect(problemas("x", "jobs: {}\n", BUENO)[0]).toContain("no tiene ninguna imagen");
  });

  it("una imagen buena con su reinicio no tiene problemas", () => {
    expect(
      problemas("x", `image: ${IMG(BUENO)}\n docker ps --filter "ancestor=${IMG(BUENO)}"`, BUENO),
    ).toEqual([]);
  });
});
