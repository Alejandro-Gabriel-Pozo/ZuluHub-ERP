import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

/**
 * Aristas de tipo puro (`arquitectura/aristas-de-tipo.cjs`; paso 2 del plan de desacople, dueño, 15/12/2026): solo se da por borrada una arista cuyas sentencias son TODAS `import type` o `export type` enteros; una
 * `import { type X }` en línea queda (con `verbatimModuleSyntax` sigue siendo un import real) y ante la duda la arista cuenta. Cada caso es una violación inyectada.
 */

type Dep = {
  resolved: string;
  module: string;
  dependencyTypes: string[];
  dynamic?: boolean;
  couldNotResolve?: boolean;
  coreModule?: boolean;
};
const require = createRequire(import.meta.url);
const { aristasDeTipoPuro, dependenciasEnEjecucion } =
  require("../../arquitectura/aristas-de-tipo.cjs") as {
    dependenciasEnEjecucion: (
      modulos: { source: string; dependencies: Dep[] }[],
      leerTexto: (archivo: string) => string | null,
    ) => Record<string, string[]>;
    aristasDeTipoPuro: (
      modulos: { source: string; dependencies: Dep[] }[],
      leerTexto: (archivo: string) => string | null,
    ) => Map<string, Set<string>>;
  };

const SOLO_TIPO = ["local", "type-only", "import"];
const dep = (modulo: string, extra: Partial<Dep> = {}): Dep => ({
  resolved: `src/${modulo}.ts`,
  module: `./${modulo}`,
  dependencyTypes: SOLO_TIPO,
  ...extra,
});
const borradas = (texto: string | null, ...dependencies: Dep[]) =>
  Object.fromEntries(
    [...aristasDeTipoPuro([{ source: "src/a.ts", dependencies }], () => texto)].map(
      ([archivo, destinos]) => [archivo, [...destinos]],
    ),
  );

describe("aristasDeTipoPuro: qué aristas se borran al compilar", () => {
  it("un `import type` y un `export type` enteros se borran", () => {
    expect(borradas('import type { A } from "./x";', dep("x"))).toEqual({
      "src/a.ts": ["src/x.ts"],
    });
    expect(borradas('export type { A } from "./x";', dep("x"))).toEqual({
      "src/a.ts": ["src/x.ts"],
    });
    expect(borradas('import type D from "./x";', dep("x"))).toEqual({ "src/a.ts": ["src/x.ts"] });
    expect(borradas('export type * from "./x";', dep("x"))).toEqual({ "src/a.ts": ["src/x.ts"] });
  });

  it("un `import { type X }` en línea NO se borra: queda como import real", () => {
    expect(borradas('import { type A } from "./x";', dep("x"))).toEqual({});
    expect(borradas('import { type A, type B } from "./x";', dep("x"))).toEqual({});
    expect(borradas('export { type A } from "./x";', dep("x"))).toEqual({});
  });

  it("si alguna sentencia al mismo archivo es real, no se borra", () => {
    const texto = 'import type { A } from "./x";\nimport { b } from "./x";';
    expect(borradas(texto, dep("x"))).toEqual({});
    const otro = 'import { b } from "./x";\nimport type { A } from "./x";';
    expect(borradas(otro, dep("x"))).toEqual({});
  });

  it("si la herramienta vio también una importación real al mismo archivo, no se borra", () => {
    const real = dep("x", { dependencyTypes: ["local", "import"] });
    expect(borradas('import type { A } from "./x";', dep("x"), real)).toEqual({});
    expect(borradas('import type { A } from "./x";', dep("x", { dynamic: true }))).toEqual({});
  });

  it("dos textos de import al mismo archivo se miran los dos", () => {
    const a = dep("x");
    const b = dep("x", { module: "./x.js" });
    expect(
      borradas('import type { A } from "./x";\nimport type { B } from "./x.js";', a, b),
    ).toEqual({
      "src/a.ts": ["src/x.ts"],
    });
    expect(borradas('import type { A } from "./x";\nimport { B } from "./x.js";', a, b)).toEqual(
      {},
    );
  });

  it("ante la duda la arista cuenta: sin texto, texto roto o sentencia que no se encuentra", () => {
    expect(borradas(null, dep("x"))).toEqual({});
    expect(borradas("import type { A } from ;", dep("x"))).toEqual({});
    expect(borradas('import type { A } from "./otro";', dep("x"))).toEqual({});
    expect(borradas("const a = 1;", dep("x"))).toEqual({});
  });

  it("solo se miran las aristas marcadas de solo tipo, resueltas y que no son del núcleo", () => {
    expect(
      borradas(
        'import type { A } from "./x";\nimport type { B } from "./y";\nimport type { C } from "node:fs";',
        dep("x", { couldNotResolve: true }),
        dep("y", { dependencyTypes: ["local", "import"] }),
        dep("fs", { module: "node:fs", coreModule: true }),
      ),
    ).toEqual({});
  });

  it("las sentencias de otros archivos o sin origen no cuentan para decidir", () => {
    const texto =
      'import type { A } from "./x";\nimport { b } from "./y";\nexport { q };\nconst q = 1;\nimport "./z";';
    expect(
      borradas(texto, dep("x"), dep("y", { dependencyTypes: ["local", "import"] }), dep("z")),
    ).toEqual({ "src/a.ts": ["src/x.ts"] });
  });

  it("un import con efecto (sin nombres) no se borra aunque la herramienta lo marque de tipo", () => {
    expect(borradas('import "./x";', dep("x"))).toEqual({});
  });

  it("un archivo sin aristas de tipo no se lee", () => {
    let lecturas = 0;
    aristasDeTipoPuro(
      [{ source: "src/a.ts", dependencies: [dep("x", { dependencyTypes: ["import"] })] }],
      () => {
        lecturas++;
        return null;
      },
    );
    expect(lecturas).toBe(0);
  });

  it("agrupa por archivo importador y junta los destinos", () => {
    const r = aristasDeTipoPuro(
      [
        { source: "src/a.ts", dependencies: [dep("x"), dep("y")] },
        { source: "src/b.ts", dependencies: [dep("x")] },
      ],
      () => 'import type { A } from "./x";\nimport type { B } from "./y";',
    );
    expect([...r.keys()]).toEqual(["src/a.ts", "src/b.ts"]);
    expect([...(r.get("src/a.ts") ?? [])]).toEqual(["src/x.ts", "src/y.ts"]);
    expect([...(r.get("src/b.ts") ?? [])]).toEqual(["src/x.ts"]);
  });
});

describe("dependenciasEnEjecucion: el grafo que usa el plan de mutación", () => {
  const arista = (resolved: string, ...tipos: string[]): Dep => ({
    resolved,
    module: resolved,
    dependencyTypes: tipos,
  });
  const TEXTO = [
    'import type { A } from "src/solo-tipo.ts";',
    'import { B } from "src/real.ts";',
    'import type { C } from "src/mixto.ts";',
    'import { D } from "src/mixto.ts";',
    'import { type E } from "src/en-linea.ts";',
  ].join("\n");

  it("las aristas de solo tipos no cuentan; una importación real al mismo destino sí", () => {
    const dep = dependenciasEnEjecucion(
      [
        {
          source: "src/a.ts",
          dependencies: [
            arista("src/solo-tipo.ts", "local", "type-only", "import"),
            arista("src/real.ts", "local", "import"),
            arista("src/mixto.ts", "local", "type-only", "import"),
            arista("src/mixto.ts", "local", "import"),
            arista("src/dinamico.ts", "local", "dynamic-import"),
            arista("src/en-linea.ts", "local", "type-only", "import"),
          ],
        },
      ],
      () => TEXTO,
    );
    expect(dep).toEqual({
      "src/a.ts": ["src/real.ts", "src/mixto.ts", "src/dinamico.ts", "src/en-linea.ts"],
    });
  });

  it("lo que no se pudo resolver y los módulos del núcleo no cuentan", () => {
    const dep = dependenciasEnEjecucion(
      [
        {
          source: "src/a.ts",
          dependencies: [
            { resolved: "x", module: "x", dependencyTypes: ["import"], couldNotResolve: true },
            { resolved: "node:fs", module: "node:fs", dependencyTypes: ["core"], coreModule: true },
            {
              resolved: "src/b.ts",
              module: "src/b.ts",
              dependencyTypes: ["import"],
              couldNotResolve: false,
              coreModule: false,
            },
          ],
        },
      ],
      () => null,
    );
    expect(dep).toEqual({ "src/a.ts": ["src/b.ts"] });
  });

  it("una importación repetida cuenta una vez", () => {
    const dep = dependenciasEnEjecucion(
      [
        {
          source: "src/a.ts",
          dependencies: [arista("src/b.ts", "import"), arista("src/b.ts", "export")],
        },
      ],
      () => null,
    );
    expect(dep).toEqual({ "src/a.ts": ["src/b.ts"] });
  });
});
