import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Cada copia de `estabilidad` corre en DOS fragmentos (`PEDERNAL_FRAGMENTO=1/2` y `2/2`; ver `.github/workflows/ci.yml` y `gate-coincide-con-ci.test.ts`).
 *
 * Previene: que partir la copia pierda o repita pruebas sin que nadie lo note (dueño, 06/12/2026: acortar el CI «sin cambiar qué se prueba»). Acá se le pide a Vitest DE VERDAD, con la configuración real
 * (`vitest.config.ts`) y el filtro del job (`test/integracion`), qué archivos corre cada fragmento: los dos juntos son exactamente los archivos de la copia entera, cada uno una sola vez.
 * Límite: mira archivos, no pruebas sueltas (el reparto de Vitest es por archivo, así que una prueba nunca queda en dos fragmentos); la cuenta de pruebas de cada fragmento la muestra el log del CI.
 */
const RAIZ = join(import.meta.dirname, "../..");

/** Los problemas de un reparto: archivos que ningún fragmento corre, que corre más de uno, o que no son de la copia entera. Lista vacía si está bien. */
function problemasDelReparto(entera: readonly string[], fragmentos: readonly string[][]): string[] {
  const problemas: string[] = [];
  const cuenta = new Map<string, number>();
  for (const fragmento of fragmentos) {
    for (const archivo of fragmento) cuenta.set(archivo, (cuenta.get(archivo) ?? 0) + 1);
  }
  for (const archivo of entera) {
    const veces = cuenta.get(archivo) ?? 0;
    if (veces === 0) problemas.push(`${archivo}: ningún fragmento lo corre`);
    if (veces > 1) problemas.push(`${archivo}: lo corren ${veces} fragmentos`);
  }
  for (const archivo of cuenta.keys()) {
    if (!entera.includes(archivo))
      problemas.push(`${archivo}: un fragmento corre algo que no es de la copia entera`);
  }
  return problemas;
}

/**
 * Los archivos que Vitest correría para `test/integracion` con ese fragmento (vacío = la copia entera), con la configuración real. No ejecuta ninguna prueba (solo arma el reparto, con el mismo
 * repartidor del `vitest run`), así que no necesita Postgres.
 */
function archivosDelFragmento(fragmento: string): string[] {
  const programa = `
    import { createVitest } from "vitest/node";
    const ctx = await createVitest("test", { watch: false, root: process.cwd(), reporters: [] });
    let especificaciones = await ctx.globTestSpecifications(["test/integracion"]);
    if (ctx.config.shard) {
      const repartidor = new ctx.config.sequence.sequencer(ctx);
      especificaciones = await repartidor.shard(Array.from(especificaciones));
    }
    const archivos = especificaciones.map((e) => e.moduleId.slice(process.cwd().length + 1)).sort();
    await ctx.close();
    process.stdout.write(JSON.stringify(archivos));
  `;
  const entorno: NodeJS.ProcessEnv = {
    ...process.env,
    PEDERNAL_FRAGMENTO: fragmento,
  };
  // Dentro de la mutación, Stryker activa un mutante por variable de entorno: no tiene que llegar a un Vitest anidado.
  delete entorno["__STRYKER_ACTIVE_MUTANT__"];
  const resultado = spawnSync(process.execPath, ["--input-type=module", "-e", programa], {
    cwd: RAIZ,
    encoding: "utf8",
    env: entorno,
    maxBuffer: 16 * 1024 * 1024,
  });
  if (resultado.status !== 0) {
    throw new Error(`no se pudo armar el reparto («${fragmento}»): ${resultado.stderr}`);
  }
  return JSON.parse(resultado.stdout) as string[];
}

describe("estabilidad en fragmentos: la unión de los dos es la copia entera", () => {
  it("los fragmentos 1/2 y 2/2 corren cada archivo de test/integracion exactamente una vez", () => {
    const entera = archivosDelFragmento("");
    const primero = archivosDelFragmento("1/2");
    const segundo = archivosDelFragmento("2/2");
    expect(entera.length).toBeGreaterThan(100);
    expect(primero.length).toBeGreaterThan(0);
    expect(segundo.length).toBeGreaterThan(0);
    expect(problemasDelReparto(entera, [primero, segundo])).toEqual([]);
    expect(primero.length + segundo.length).toBe(entera.length);
  });
});

describe("problemasDelReparto: las violaciones se ven", () => {
  const entera = ["a.test.ts", "b.test.ts", "c.test.ts", "d.test.ts"];

  it("un reparto completo y sin repetidos no tiene problemas", () => {
    expect(
      problemasDelReparto(entera, [
        ["a.test.ts", "c.test.ts"],
        ["b.test.ts", "d.test.ts"],
      ]),
    ).toEqual([]);
  });

  it("VIOLACIÓN: un archivo que ningún fragmento corre", () => {
    expect(problemasDelReparto(entera, [["a.test.ts", "c.test.ts"], ["b.test.ts"]])).toEqual([
      "d.test.ts: ningún fragmento lo corre",
    ]);
  });

  it("VIOLACIÓN: un archivo que corren los dos fragmentos", () => {
    expect(
      problemasDelReparto(entera, [
        ["a.test.ts", "b.test.ts", "c.test.ts"],
        ["b.test.ts", "d.test.ts"],
      ]),
    ).toEqual(["b.test.ts: lo corren 2 fragmentos"]);
  });

  it("VIOLACIÓN: un fragmento que corre algo que no es de la copia entera", () => {
    expect(
      problemasDelReparto(entera, [
        ["a.test.ts", "c.test.ts", "x.test.ts"],
        ["b.test.ts", "d.test.ts"],
      ]),
    ).toEqual(["x.test.ts: un fragmento corre algo que no es de la copia entera"]);
  });

  it("VIOLACIÓN: un solo fragmento de los dos (la mitad de la copia se pierde)", () => {
    expect(problemasDelReparto(entera, [["a.test.ts", "c.test.ts"]])).toEqual([
      "b.test.ts: ningún fragmento lo corre",
      "d.test.ts: ningún fragmento lo corre",
    ]);
  });
});
