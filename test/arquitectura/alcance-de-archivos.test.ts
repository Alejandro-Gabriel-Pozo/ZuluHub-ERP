import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

/**
 * Presupuesto de alcance (`arquitectura/alcance-de-archivos.cjs`, datos en `arquitectura/deuda/alcance-de-archivos.json`; PR1 del arnés de selección, dueño, 15/12/2026): ningún archivo de código de `src/`
 * lo alcanza por importaciones (sin contar `import type`) más del 50 % de las pruebas sin estar declarado con su motivo, y lo declarado no crece. Previene: que un cambio de una línea encienda decenas de grupos
 * de mutación (medido: `fiscal/superficie/facturacion.ts`, una línea, arrastraba 53 de 162 grupos). Cada caso de abajo es una violación inyectada: si se debilita la regla, se pone rojo.
 */

type Arista = {
  resolved: string;
  module: string;
  dependencyTypes: string[];
  couldNotResolve?: boolean;
  coreModule?: boolean;
};
type Modulo = { source: string; dependencies: Arista[] };
type Presupuesto = { vence?: unknown; archivos?: unknown };
type Entrada = {
  alcance: Map<string, number>;
  total: number;
  existentes: Set<string>;
  presupuesto: Presupuesto;
  hoy: string;
  cantidadMaxima: number;
};

const require = createRequire(import.meta.url);
const alcanceDeArchivos = require("../../arquitectura/alcance-de-archivos.cjs") as {
  UMBRAL_DE_ALCANCE: number;
  HISTERESIS: number;
  HOLGURA_AL_DECLARAR: number;
  HOLGURA_TOLERADA: number;
  DIAS_MAXIMOS_DE_VIGENCIA: number;
  sumarDias: (fecha: string, dias: number) => string;
  dependenciasEnEjecucion: (
    modulos: Modulo[],
    leerTexto: (archivo: string) => string | null,
  ) => Record<string, string[]>;
  contarAlcance: (
    dependencias: Record<string, string[]>,
    esPrueba: (archivo: string) => boolean,
  ) => { total: number; cuantas: Map<string, number> };
  evaluarElAlcance: (entrada: Entrada) => string[];
};
const {
  UMBRAL_DE_ALCANCE,
  HISTERESIS,
  HOLGURA_AL_DECLARAR,
  HOLGURA_TOLERADA,
  DIAS_MAXIMOS_DE_VIGENCIA,
  sumarDias,
  dependenciasEnEjecucion,
  contarAlcance,
  evaluarElAlcance,
} = alcanceDeArchivos;

describe("alcance de archivos: la regla (cada caso es una violación inyectada o un no-caso)", () => {
  const HOY = "2026-12-15";
  /** 100 pruebas: cada archivo alcanzado por `n` de ellas tiene `n` %. */
  const base = (alcance: [string, number][], presupuesto: Presupuesto): Entrada => ({
    alcance: new Map(alcance),
    total: 100,
    existentes: new Set(alcance.map(([archivo]) => archivo).concat(["src/otro.ts"])),
    presupuesto,
    hoy: HOY,
    cantidadMaxima: 5,
  });
  const decl = (maximo: number, motivo = "es una primitiva") => ({ maximo, motivo });
  const vence = "2027-02-01";

  it("un presupuesto sano, con todo declarado y dentro de su máximo, cumple", () => {
    const e = base([["src/a.ts", 60]], { vence, archivos: { "src/a.ts": decl(62) } });
    expect(evaluarElAlcance(e)).toEqual([]);
  });

  it("un archivo que pasa el umbral sin declararse falla, y exactamente en el umbral también", () => {
    const e = base(
      [
        ["src/a.ts", UMBRAL_DE_ALCANCE],
        ["src/b.ts", UMBRAL_DE_ALCANCE - 1],
      ],
      { vence, archivos: {} },
    );
    expect(evaluarElAlcance(e)).toEqual([
      "src/a.ts: lo alcanza el 50.0 % de las pruebas (umbral 50 %) y no está declarado: sacale la dependencia que lo acerca a todo, o declaralo con su motivo en arquitectura/deuda/alcance-de-archivos.json",
    ]);
  });

  it("un archivo declarado cuyo alcance creció por encima de su máximo falla", () => {
    const e = base([["src/a.ts", 66]], { vence, archivos: { "src/a.ts": decl(65) } });
    expect(evaluarElAlcance(e)).toEqual([
      "src/a.ts: su alcance creció a 66.0 % (máximo declarado 65 %); quitá lo que lo hizo crecer",
    ]);
  });

  it("un archivo declarado que justo llega a su máximo cumple", () => {
    const e = base([["src/a.ts", 65]], { vence, archivos: { "src/a.ts": decl(65) } });
    expect(evaluarElAlcance(e)).toEqual([]);
  });

  it("una declaración vencida falla", () => {
    const e = base([["src/a.ts", 60]], { vence: "2026-12-14", archivos: { "src/a.ts": decl(62) } });
    expect(evaluarElAlcance(e)).toEqual([
      "alcance-de-archivos.json: la declaración venció el 2026-12-14: revisá cada archivo (¿bajó?, ¿sigue su motivo?) y renová el plazo a propósito",
    ]);
  });

  it("vence hoy todavía cumple", () => {
    const e = base([["src/a.ts", 60]], { vence: HOY, archivos: { "src/a.ts": decl(62) } });
    expect(evaluarElAlcance(e)).toEqual([]);
  });

  it("un plazo de más de 90 días falla, y justo 90 cumple", () => {
    const largo = sumarDias(HOY, DIAS_MAXIMOS_DE_VIGENCIA + 1);
    const justo = sumarDias(HOY, DIAS_MAXIMOS_DE_VIGENCIA);
    expect(
      evaluarElAlcance(
        base([["src/a.ts", 60]], { vence: largo, archivos: { "src/a.ts": decl(62) } }),
      ),
    ).toEqual([`alcance-de-archivos.json: «vence» (${largo}) pasa de 90 días desde hoy (${HOY})`]);
    expect(
      evaluarElAlcance(
        base([["src/a.ts", 60]], { vence: justo, archivos: { "src/a.ts": decl(62) } }),
      ),
    ).toEqual([]);
  });

  it("un «vence» que no es una fecha falla", () => {
    for (const malo of [undefined, 20270201, "mañana", "2027-2-1"]) {
      expect(evaluarElAlcance(base([], { vence: malo, archivos: {} }))).toEqual([
        "alcance-de-archivos.json: «vence» tiene que ser una fecha AAAA-MM-DD",
      ]);
    }
  });

  it("un «vence» que parece fecha pero no lo es del todo, o que no es texto, falla", () => {
    for (const malo of ["x2027-02-01", "2027-02-01x", ["2027-02-01"], ["2027-02-01", "x"]]) {
      expect(evaluarElAlcance(base([], { vence: malo, archivos: {} }))).toEqual([
        "alcance-de-archivos.json: «vence» tiene que ser una fecha AAAA-MM-DD",
      ]);
    }
  });

  it("un máximo de 100 % es válido y el de 101 no", () => {
    expect(
      evaluarElAlcance(base([["src/a.ts", 100]], { vence, archivos: { "src/a.ts": decl(100) } })),
    ).toEqual([]);
  });

  it("tantos archivos declarados como la cantidad aceptada cumple", () => {
    const e = {
      ...base([["src/a.ts", 60]], { vence, archivos: { "src/a.ts": decl(62) } }),
      cantidadMaxima: 1,
    };
    expect(evaluarElAlcance(e)).toEqual([]);
  });

  it("las declaraciones de archivos que ya no existen salen ordenadas por nombre", () => {
    const e = base([], {
      vence,
      archivos: { "src/z.ts": decl(60), "src/a.ts": decl(60), "src/m.ts": decl(60) },
    });
    e.existentes = new Set();
    expect(evaluarElAlcance(e).map((p) => p.split(":")[0])).toEqual([
      "src/a.ts",
      "src/m.ts",
      "src/z.ts",
    ]);
  });

  it("la declaración de un archivo que ya no existe falla", () => {
    const e = base([["src/a.ts", 60]], {
      vence,
      archivos: { "src/a.ts": decl(62), "src/borrado.ts": decl(60) },
    });
    expect(evaluarElAlcance(e)).toEqual([
      "src/borrado.ts: ya no existe; sacalo de arquitectura/deuda/alcance-de-archivos.json",
    ]);
  });

  it("un archivo declarado que ya bajó del umbral falla; apenas por debajo (dentro de la histéresis) no", () => {
    const bajo = UMBRAL_DE_ALCANCE - HISTERESIS - 1;
    const apenas = UMBRAL_DE_ALCANCE - HISTERESIS;
    expect(
      evaluarElAlcance(base([["src/a.ts", bajo]], { vence, archivos: { "src/a.ts": decl(50) } })),
    ).toEqual([
      "src/a.ts: bajó a 44.0 %, por debajo del umbral: sacalo de arquitectura/deuda/alcance-de-archivos.json",
    ]);
    expect(
      evaluarElAlcance(base([["src/a.ts", apenas]], { vence, archivos: { "src/a.ts": decl(50) } })),
    ).toEqual([]);
  });

  it("un archivo declarado que no alcanza ninguna prueba se trata como alcance 0 %", () => {
    const e = base([], { vence, archivos: { "src/otro.ts": decl(50) } });
    expect(evaluarElAlcance(e)).toEqual([
      "src/otro.ts: bajó a 0.0 %, por debajo del umbral: sacalo de arquitectura/deuda/alcance-de-archivos.json",
    ]);
  });

  it("un máximo que quedó muy por encima de su alcance real hay que bajarlo (solo baja)", () => {
    const alcance = 60;
    const holgado = alcance + HOLGURA_TOLERADA + 1;
    const tolerado = alcance + HOLGURA_TOLERADA;
    expect(
      evaluarElAlcance(
        base([["src/a.ts", alcance]], { vence, archivos: { "src/a.ts": decl(holgado) } }),
      ),
    ).toEqual([
      `src/a.ts: su alcance bajó a 60.0 %: bajá el máximo (hoy ${holgado} %) a ${alcance + HOLGURA_AL_DECLARAR}`,
    ]);
    expect(
      evaluarElAlcance(
        base([["src/a.ts", alcance]], { vence, archivos: { "src/a.ts": decl(tolerado) } }),
      ),
    ).toEqual([]);
  });

  it("el informe muestra el alcance con un decimal", () => {
    const e: Entrada = {
      ...base([["src/a.ts", 1]], { vence, archivos: { "src/a.ts": decl(67) } }),
      total: 3, // 1/3 = 33,3 %: acá se usa un total distinto para forzar decimales
    };
    // 33,3 % < umbral − histéresis: lo que se verifica es el formato con un decimal
    expect(evaluarElAlcance(e)).toEqual([
      "src/a.ts: bajó a 33.3 %, por debajo del umbral: sacalo de arquitectura/deuda/alcance-de-archivos.json",
    ]);
  });

  it("más archivos declarados que la cantidad que se aceptó falla", () => {
    const archivos = Object.fromEntries(
      ["a", "b", "c"].map((n) => [`src/${n}.ts`, decl(62)] as const),
    );
    const e = {
      ...base(
        ["a", "b", "c"].map((n) => [`src/${n}.ts`, 60] as [string, number]),
        { vence, archivos },
      ),
      cantidadMaxima: 2,
    };
    expect(evaluarElAlcance(e)).toEqual([
      "alcance-de-archivos.json: 3 archivos declarados, más que los 2 que se aceptaron; solo baja",
    ]);
  });

  it("una declaración mal formada falla y nombra el archivo", () => {
    const a = (archivos: unknown) => evaluarElAlcance(base([], { vence, archivos }));
    expect(a({ "src/x.ts": { maximo: 60 } })).toEqual([
      "alcance-de-archivos.json: «src/x.ts» tiene que llevar su «motivo»",
    ]);
    expect(a({ "src/x.ts": { maximo: 60, motivo: "  " } })).toEqual([
      "alcance-de-archivos.json: «src/x.ts» tiene que llevar su «motivo»",
    ]);
    const maximoMalo =
      "alcance-de-archivos.json: «src/x.ts» tiene que llevar «maximo» entero entre 50 y 100";
    for (const maximo of [49, 101, 60.5, "60", undefined]) {
      expect(a({ "src/x.ts": { maximo, motivo: "m" } })).toEqual([maximoMalo]);
    }
    expect(a({ "src/x.ts": "no es un objeto" })).toEqual([maximoMalo]);
    expect(a({ "src/x.ts": null })).toEqual([maximoMalo]);
    expect(a({ "src/x.ts": [1] })).toEqual([maximoMalo]);
  });

  it("«archivos» que no es un objeto falla y no sigue", () => {
    for (const malo of [undefined, null, [], "x", 3]) {
      expect(evaluarElAlcance(base([["src/a.ts", 99]], { vence, archivos: malo }))).toEqual([
        "alcance-de-archivos.json: «archivos» tiene que ser { <archivo>: { maximo, motivo } }",
      ]);
    }
  });

  it("los problemas salen ordenados por archivo (la misma entrada da siempre el mismo informe)", () => {
    const e = base(
      [
        ["src/z.ts", 70],
        ["src/m.ts", 70],
        ["src/b.ts", 70],
      ],
      { vence, archivos: {} },
    );
    expect(evaluarElAlcance(e).map((p) => p.split(":")[0])).toEqual([
      "src/b.ts",
      "src/m.ts",
      "src/z.ts",
    ]);
  });
});

describe("alcance de archivos: el cálculo", () => {
  const arista = (resolved: string, ...tipos: string[]): Arista => ({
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

  it("cada archivo cuenta las pruebas cuyo cierre de importaciones lo incluye (la prueba, a sí misma)", () => {
    const dep = {
      "src/a.test.ts": ["src/a.ts"],
      "src/b.test.ts": ["src/b.ts", "src/a.ts"],
      "src/a.ts": ["src/base.ts"],
      "src/b.ts": ["src/base.ts"],
      "src/base.ts": [],
      "src/ciclo1.ts": ["src/ciclo2.ts"],
      "src/ciclo2.ts": ["src/ciclo1.ts"],
      "src/c.test.ts": ["src/ciclo1.ts"],
      "src/apps-no.ts": [],
    };
    const { total, cuantas } = contarAlcance(dep, (a) => a.endsWith(".test.ts"));
    expect(total).toBe(3);
    expect(Object.fromEntries(cuantas)).toEqual({
      "src/a.test.ts": 1,
      "src/a.ts": 2,
      "src/base.ts": 2,
      "src/b.test.ts": 1,
      "src/b.ts": 1,
      "src/c.test.ts": 1,
      "src/ciclo1.ts": 1,
      "src/ciclo2.ts": 1,
    });
  });

  it("un archivo importado que no es un nodo del grafo cuenta una vez y no inventa otros", () => {
    const { cuantas } = contarAlcance({ "src/a.test.ts": ["src/fuera.ts"] }, (a) =>
      a.endsWith(".test.ts"),
    );
    expect([...cuantas]).toEqual([
      ["src/a.test.ts", 1],
      ["src/fuera.ts", 1],
    ]);
  });

  it("un archivo que ninguna prueba alcanza no figura", () => {
    const { cuantas } = contarAlcance({ "src/a.test.ts": [], "src/solo.ts": [] }, (a) =>
      a.endsWith(".test.ts"),
    );
    expect(cuantas.has("src/solo.ts")).toBe(false);
  });

  it("sumarDias cruza fin de mes y de año", () => {
    expect(sumarDias("2026-12-15", 90)).toBe("2027-03-15");
    expect(sumarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(sumarDias("2026-12-15", 0)).toBe("2026-12-15");
  });
});
