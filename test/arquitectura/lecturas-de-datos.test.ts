import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, globSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import arranque from "../integracion/lecturas-de-datos-global";

/**
 * El mapa de qué prueba lee qué archivo de datos (`arquitectura/lecturas-de-datos.json`) sale de una MEDICIÓN, no de la memoria: el trazador anota las lecturas y el verificador
 * falla si una prueba abrió un dato que el mapa no declara. Cada caso es una violación inyectada: si se quita el chequeo, la lectura no declarada pasa.
 */
const require = createRequire(import.meta.url);
const { ES_DATO_VIGILADO, lecturasMedidas, noDeclaradas, mapaDesde } =
  require("../../arquitectura/verificar-lecturas-de-datos.cjs") as {
    ES_DATO_VIGILADO: (archivo: string) => boolean;
    lecturasMedidas: (texto: string) => Map<string, Set<string>>;
    noDeclaradas: (
      medidas: Map<string, Set<string>>,
      declaradas: Record<string, string[]>,
    ) => string[];
    mapaDesde: (
      medidas: Map<string, Set<string>>,
      existentes: (patron: string) => string[],
    ) => Record<string, string[]>;
  };

const RAIZ = join(import.meta.dirname, "../..");
const MAPA = JSON.parse(
  readFileSync(join(RAIZ, "arquitectura/lecturas-de-datos.json"), "utf8"),
) as Record<string, string[]>;
// Solo lo que git versiona: un informe generado en tu máquina no cuenta (en el CI no existe).
const VERSIONADOS = new Set(
  execFileSync("git", ["ls-files"], { cwd: RAIZ, encoding: "utf8" }).split("\n"),
);
const traza = (...lineas: string[][]) => lineas.map((l) => `${l.join("\t")}\n`).join("");

describe("qué archivos de datos son vigilados", () => {
  it.each([
    "arquitectura/pantallas/funciones.json",
    "arquitectura/deuda/funciones-sin-pantalla.json",
    "arquitectura/decisiones/registro/DEC-STK-009.json",
    "src/capacidades/vocabulario/congelado/caja.json",
    ".github/workflows/ajustar-perillas-de-cliente.yml",
  ])("%s es un dato", (archivo) => {
    expect(ES_DATO_VIGILADO(archivo)).toBe(true);
  });

  it.each([
    ["el código del guardián", "arquitectura/contratos/guardian.cjs"],
    [
      "los contratos del guardián (son su comportamiento)",
      "arquitectura/contratos/excepciones.json",
    ],
    ["un informe generado", "arquitectura/deuda/informe.json"],
    ["el CI", ".github/workflows/ci.yml"],
    ["código del producto", "src/modulos/caja/dominio/cobrar.ts"],
    ["el package-lock", "package-lock.json"],
  ])("%s NO es un dato: sigue siendo lo que el grafo no explica", (_nombre, archivo) => {
    expect(ES_DATO_VIGILADO(archivo)).toBe(false);
  });
});

describe("lecturasMedidas: solo cuenta leer el CONTENIDO de un dato vigilado", () => {
  it("lee, abre y recorre cuentan; mirar, preguntar si existe o copiar no", () => {
    const m = lecturasMedidas(
      traza(
        ["test/a.test.ts", "arquitectura/pantallas/funciones.json", "readFileSync"],
        ["test/b.test.ts", "arquitectura/pantallas/funciones.json", "statSync"],
        ["test/c.test.ts", "arquitectura/pantallas/funciones.json", "copyFileSync"],
        ["test/d.test.ts", "arquitectura/pantallas/funciones.json", "existsSync"],
        ["test/e.test.ts", "arquitectura/pantallas/funciones.json", "openSync"],
      ),
    );
    expect([...m.keys()].sort()).toEqual(["test/a.test.ts", "test/e.test.ts"]);
  });

  it("ignora lo que no es un dato vigilado y lo que no se pudo atribuir a una prueba", () => {
    const m = lecturasMedidas(
      traza(
        ["test/a.test.ts", "src/modulos/caja/dominio/cobrar.ts", "readFileSync"],
        ["test/a.test.ts", "arquitectura/contratos/guardian.cjs", "readFileSync"],
        ["?", "arquitectura/pantallas/funciones.json", "readFileSync"],
      ),
    );
    expect(m.size).toBe(0);
  });
});

describe("noDeclaradas: una lectura sin declarar falla", () => {
  const medidas = lecturasMedidas(
    traza(["test/arquitectura/x.test.ts", "arquitectura/pantallas/funciones.json", "readFileSync"]),
  );

  it("VIOLACIÓN INYECTADA: una prueba que lee un dato que el mapa no declara se nombra", () => {
    expect(noDeclaradas(medidas, {})).toEqual([
      "test/arquitectura/x.test.ts lee arquitectura/pantallas/funciones.json",
    ]);
  });

  it("declarar el dato para ESA prueba la deja pasar; declararlo para otra no", () => {
    expect(
      noDeclaradas(medidas, { "test/arquitectura/x.test.ts": ["arquitectura/pantallas/*.json"] }),
    ).toEqual([]);
    expect(
      noDeclaradas(medidas, {
        "test/arquitectura/otra.test.ts": ["arquitectura/pantallas/funciones.json"],
      }),
    ).toHaveLength(1);
  });
});

describe("mapaDesde: arma el mapa desde lo medido", () => {
  const existentes = (patron: string) =>
    patron === "arquitectura/deuda/*.json"
      ? ["arquitectura/deuda/a.json", "arquitectura/deuda/b.json"]
      : [patron.replace("*.json", "uno.json"), patron.replace("*.json", "dos.json")];

  it("si la prueba leyó TODOS los datos de una carpeta, declara la carpeta (un archivo nuevo queda cubierto)", () => {
    const m = lecturasMedidas(
      traza(
        ["t.test.ts", "arquitectura/deuda/a.json", "readFileSync"],
        ["t.test.ts", "arquitectura/deuda/b.json", "readFileSync"],
      ),
    );
    expect(mapaDesde(m, existentes)).toEqual({ "t.test.ts": ["arquitectura/deuda/*.json"] });
  });

  it("si la carpeta tiene algo que NO es un dato (la configuración de la mutación) no se declara la carpeta: un patrón no explica lo que no es dato", () => {
    const m = lecturasMedidas(
      traza(
        ["t.test.ts", "arquitectura/deuda/a.json", "readFileSync"],
        ["t.test.ts", "arquitectura/deuda/b.json", "readFileSync"],
      ),
    );
    const conConfiguracion = (patron: string) => [
      ...existentes(patron),
      "arquitectura/niveles-de-mutacion.json",
    ];
    expect(mapaDesde(m, conConfiguracion)).toEqual({
      "t.test.ts": ["arquitectura/deuda/a.json", "arquitectura/deuda/b.json"],
    });
  });

  it("si leyó solo algunos, declara cada uno por su nombre", () => {
    const m = lecturasMedidas(traza(["t.test.ts", "arquitectura/deuda/uno.json", "readFileSync"]));
    expect(mapaDesde(m, existentes)).toEqual({ "t.test.ts": ["arquitectura/deuda/uno.json"] });
  });
});

describe("el mapa declarado", () => {
  it("apunta a pruebas y a datos que existen, y todo lo que declara es un dato vigilado", () => {
    expect(Object.keys(MAPA).length).toBeGreaterThan(0);
    for (const [prueba, patrones] of Object.entries(MAPA)) {
      expect(existsSync(join(RAIZ, prueba)), prueba).toBe(true);
      expect(patrones.length, prueba).toBeGreaterThan(0);
      for (const patron of patrones) {
        const archivos = globSync(patron, { cwd: RAIZ }).filter((a) => VERSIONADOS.has(a));
        expect(archivos.length, `${prueba}: ${patron}`).toBeGreaterThan(0);
        for (const archivo of archivos) expect(ES_DATO_VIGILADO(archivo), archivo).toBe(true);
      }
    }
  });

  it("funciones.json lo lee funciones-con-pantalla (medido)", () => {
    expect(MAPA["test/arquitectura/funciones-con-pantalla.test.ts"]).toContain(
      "arquitectura/pantallas/funciones.json",
    );
  });
});

describe("el trazador de verdad", () => {
  const trazar = (codigo: string, prueba: string) => {
    const carpeta = mkdtempSync(join(tmpdir(), "traza-"));
    try {
      const salida = join(carpeta, "traza.tsv");
      spawnSync(
        process.execPath,
        ["--require", join(RAIZ, "arquitectura/trazar-lecturas.cjs"), "-e", codigo],
        {
          cwd: RAIZ,
          env: { ...process.env, NODE_OPTIONS: "", TRAZA_SALIDA: salida, TRAZA_PRUEBA: prueba },
        },
      );
      return existsSync(salida) ? readFileSync(salida, "utf8") : "";
    } finally {
      rmSync(carpeta, { recursive: true, force: true });
    }
  };

  it("anota leer un dato, atribuido a la prueba en curso, y no anota mirarlo", () => {
    const leido = trazar(
      `require("node:fs").readFileSync("arquitectura/pantallas/funciones.json")`,
      "test/arquitectura/x.test.ts",
    );
    expect(leido).toContain(
      "test/arquitectura/x.test.ts\tarquitectura/pantallas/funciones.json\treadFileSync",
    );
    const mirado = trazar(
      `require("node:fs").statSync("arquitectura/pantallas/funciones.json")`,
      "test/arquitectura/x.test.ts",
    );
    expect(mirado).toBe("");
  });

  it("sin TRAZA_SALIDA no hace nada", () => {
    const r = spawnSync(
      process.execPath,
      [
        "--require",
        join(RAIZ, "arquitectura/trazar-lecturas.cjs"),
        "-e",
        `process.stdout.write("ok")`,
      ],
      { cwd: RAIZ, env: { ...process.env, NODE_OPTIONS: "", TRAZA_SALIDA: "" }, encoding: "utf8" },
    );
    expect(r.stdout).toBe("ok");
  });
});

describe("el verificador de la línea de comandos", () => {
  const correr = (lineas: string[][]) => {
    const carpeta = mkdtempSync(join(tmpdir(), "traza-"));
    try {
      const archivo = join(carpeta, "traza.tsv");
      writeFileSync(archivo, traza(...lineas));
      return spawnSync(
        process.execPath,
        [join(RAIZ, "arquitectura/verificar-lecturas-de-datos.cjs"), archivo],
        {
          cwd: RAIZ,
          encoding: "utf8",
        },
      );
    } finally {
      rmSync(carpeta, { recursive: true, force: true });
    }
  };

  it("sale con 1 y nombra la lectura si una prueba abrió un dato que no declara", () => {
    const r = correr([
      [
        "test/arquitectura/inventada.test.ts",
        "arquitectura/pantallas/funciones.json",
        "readFileSync",
      ],
    ]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(
      "test/arquitectura/inventada.test.ts lee arquitectura/pantallas/funciones.json",
    );
  });

  it("sale con 0 si todo lo que se leyó está declarado", () => {
    const r = correr([
      [
        "test/arquitectura/funciones-con-pantalla.test.ts",
        "arquitectura/pantallas/funciones.json",
        "readFileSync",
      ],
    ]);
    expect(r.status).toBe(0);
  });
});

describe("el cierre de la corrida de Node (lo que el job `pruebas` del CI corre al terminar)", () => {
  const conTraza = (lineas: string[][] | null, comprobar: () => void) => {
    const carpeta = mkdtempSync(join(tmpdir(), "traza-"));
    const anterior = process.env["TRAZA_SALIDA"];
    try {
      if (lineas === null) delete process.env["TRAZA_SALIDA"];
      else {
        const archivo = join(carpeta, "traza.tsv");
        writeFileSync(archivo, traza(...lineas));
        process.env["TRAZA_SALIDA"] = archivo;
      }
      comprobar();
    } finally {
      if (anterior === undefined) delete process.env["TRAZA_SALIDA"];
      else process.env["TRAZA_SALIDA"] = anterior;
      rmSync(carpeta, { recursive: true, force: true });
    }
  };

  it("VIOLACIÓN INYECTADA: falla la corrida si una prueba abrió un dato que el mapa no declara", () => {
    conTraza(
      [
        [
          "test/arquitectura/inventada.test.ts",
          "arquitectura/pantallas/funciones.json",
          "readFileSync",
        ],
      ],
      () => {
        expect(() => arranque()()).toThrow(
          "test/arquitectura/inventada.test.ts lee arquitectura/pantallas/funciones.json",
        );
      },
    );
  });

  it("no falla si todo lo leído está declarado, ni si no hubo trazador", () => {
    conTraza(
      [
        [
          "test/arquitectura/funciones-con-pantalla.test.ts",
          "arquitectura/pantallas/funciones.json",
          "readFileSync",
        ],
      ],
      () => {
        expect(() => arranque()()).not.toThrow();
      },
    );
    conTraza(null, () => {
      expect(() => arranque()()).not.toThrow();
    });
  });
});
