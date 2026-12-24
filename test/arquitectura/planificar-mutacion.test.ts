import {
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { RAIZ_ORIGINAL } from "./guardian-apoyo";

/**
 * El planificador decide qué grupos de mutación corre un PR. Cada decisión que previene un
 * resultado de mutación obsoleto tiene acá el cambio que la dispara: si se la quita, el caso falla.
 */

type Grupo = {
  grupo: string;
  archivos: string;
  pruebas?: string;
  minutos?: number;
  expandidos: string[];
};
type Ci = { antes: string | null; despues: string | null };
type Plan = {
  completo: boolean;
  motivo: string;
  grupos: { grupo: string; archivos: string; pruebas: string }[];
};
const require = createRequire(import.meta.url);
const { cargarLosGrupos } = require("../../arquitectura/grupos-de-mutacion.cjs") as {
  cargarLosGrupos: (raiz: string) => {
    grupos: { id: string; grupo: string; archivos: string; minutos: number; pruebas?: string }[];
    mutate: string[];
  };
};
const {
  planificar,
  planificarEstabilidad,
  ordenarPorDuracion,
  cambioDeCiAfecta,
  partirCi,
  LECTURAS_DE_APPS,
  LECTURAS_DE_DATOS,
  JOBS_AJENOS_A_LA_MUTACION,
  expandir,
  archivoDe,
  conEnlacesDelGuardian,
  leerArchivosDelGuardian,
} = require("../../arquitectura/planificar-mutacion.cjs") as {
  planificar: (e: {
    cambios: string[];
    grupos: Grupo[];
    dependencias: Record<string, string[]>;
    ci?: Ci;
    lecturas?: Record<string, string[]>;
    lecturasDeDatos?: Record<string, string[]>;
    borrados?: string[];
  }) => Plan;
  planificarEstabilidad: (e: { cambios: string[]; dependencias: Record<string, string[]> }) => {
    corre: boolean;
    motivo: string;
  };
  ordenarPorDuracion: <G extends { minutos?: number }>(grupos: readonly G[]) => G[];
  cambioDeCiAfecta: (ci: Ci | undefined, ajenos: readonly string[]) => boolean;
  partirCi: (texto: string) => { cabecera: string; jobs: Map<string, string> } | null;
  LECTURAS_DE_APPS: Record<string, string[]>;
  LECTURAS_DE_DATOS: Record<string, string[]>;
  JOBS_AJENOS_A_LA_MUTACION: string[];
  expandir: (patrones: string, raiz: string) => string[];
  archivoDe: (entrada: string) => string;
  conEnlacesDelGuardian: (
    dependencias: Record<string, string[]>,
    archivosDelGuardian: string[],
  ) => Record<string, string[]>;
  leerArchivosDelGuardian: (raiz: string) => string[];
};

const { esDatoDeclarado } = require("../../arquitectura/datos-declarados.cjs") as {
  esDatoDeclarado: (archivo: string, lecturas: Record<string, string[]>) => boolean;
};

const RAIZ = join(import.meta.dirname, "../..");
const CI_REAL = readFileSync(join(RAIZ, ".github/workflows/ci.yml"), "utf8");

// Grafo de juguete: dos módulos de dominio que comparten una primitiva y un auxiliar de pruebas.
const DEPENDENCIAS: Record<string, string[]> = {
  "src/primitivas/resultado.ts": [],
  "src/a/dominio/a.ts": ["src/primitivas/resultado.ts"],
  "src/b/dominio/b.ts": ["src/primitivas/resultado.ts"],
  "src/a/dominio/a.test.ts": ["src/a/dominio/a.ts"],
  "src/b/dominio/b.test.ts": ["src/b/dominio/b.ts", "test/utilidades/auxiliar.ts"],
  "src/c/dominio/c.ts": [],
  "src/c/dominio/c.test.ts": ["src/c/dominio/c.ts"],
  "test/utilidades/auxiliar.ts": [],
  "test/integracion/global.ts": ["src/primitivas/resultado.ts"],
};
const GRUPOS: Grupo[] = [
  {
    grupo: "a",
    archivos: "src/a/dominio/*.ts",
    pruebas: "src/a",
    expandidos: ["src/a/dominio/a.ts"],
  },
  { grupo: "b", archivos: "src/b/dominio/*.ts", expandidos: ["src/b/dominio/b.ts"] },
  { grupo: "c", archivos: "src/c/dominio/*.ts", expandidos: ["src/c/dominio/c.ts"] },
];
const plan = (cambios: string[]): Plan =>
  planificar({ cambios, grupos: GRUPOS, dependencias: DEPENDENCIAS });
const nombres = (p: Plan) => p.grupos.map((g) => g.grupo);

describe("planificador de mutación: qué grupos corren", () => {
  it("un cambio en un archivo mutado corre solo su grupo, y solo ese archivo", () => {
    const p = plan(["src/a/dominio/a.ts"]);
    expect(p.completo).toBe(false);
    expect(p.grupos).toEqual([{ grupo: "a", archivos: "src/a/dominio/a.ts", pruebas: "src/a" }]);
  });

  it("un cambio en lo que importa un archivo mutado corre a todos los que lo usan", () => {
    expect(nombres(plan(["src/primitivas/resultado.ts"]))).toEqual(["a", "b"]);
  });

  it("un cambio en una prueba corre los archivos que esa prueba importa", () => {
    expect(nombres(plan(["src/a/dominio/a.test.ts"]))).toEqual(["a"]);
  });

  it("un cambio en un auxiliar de pruebas compartido corre los grupos de las pruebas que lo importan", () => {
    expect(nombres(plan(["test/utilidades/auxiliar.ts"]))).toEqual(["b"]);
  });

  it("lo que vitest carga antes de todas las pruebas afecta a todo lo que ellas cubren", () => {
    expect(nombres(plan(["test/integracion/global.ts"]))).toEqual(["a", "b", "c"]);
  });

  it("un PR que solo toca documentación o migraciones no corre ningún grupo", () => {
    const p = plan(["README.md", "migraciones/0006_algo.sql"]);
    expect(p).toMatchObject({ completo: false, grupos: [] });
  });

  it.each([
    ["la configuración de Stryker", "stryker.config.mjs"],
    ["las dependencias", "package.json"],
    ["la configuración de vitest", "vitest.config.ts"],
    ["el workflow", ".github/workflows/ci.yml"],
    ["un grupo de mutación", "arquitectura/mutacion/cantidad.json"],
    ["el cargador de los grupos", "arquitectura/grupos-de-mutacion.cjs"],
    ["un archivo borrado (no está en el grafo)", "src/a/dominio/borrado.ts"],
  ])("si cambia %s corren todos los grupos completos", (_nombre, archivo) => {
    const p = plan([archivo]);
    expect(p.completo).toBe(true);
    expect(p.grupos).toEqual(
      GRUPOS.map(({ grupo, archivos, pruebas }) => ({ grupo, archivos, pruebas: pruebas ?? "" })),
    );
  });

  it("lo desconocido gana a lo ignorable: un .md junto a un archivo fuera del grafo corre todo", () => {
    expect(plan(["README.md", "tsconfig.json"]).completo).toBe(true);
  });
});

describe("planificador de mutación: el código del guardián (arquitectura/contratos y arquitectura/deuda)", () => {
  // Lo que el grafo de importaciones no ve: datos, procesos lanzados y archivos que el verificador lee.
  const CONTRATOS = [
    "arquitectura/contratos/a.cjs",
    "arquitectura/contratos/b.cjs",
    "arquitectura/contratos/datos.json",
    "arquitectura/deuda/c.cjs",
    "arquitectura/deuda/registro.json",
  ];
  const grafo = (): Record<string, string[]> =>
    conEnlacesDelGuardian(
      {
        ...DEPENDENCIAS,
        "test/arquitectura/guardian-apoyo.ts": [],
        "test/arquitectura/guardian-x.test.ts": ["test/arquitectura/guardian-apoyo.ts"],
        "test/arquitectura/lint.test.ts": [],
      },
      CONTRATOS,
    );
  const GRUPOS_CON_GUARDIAN: Grupo[] = [
    ...GRUPOS,
    {
      grupo: "guardián (a)",
      archivos: "arquitectura/contratos/a.cjs",
      pruebas: "test/arquitectura/guardian-x.test.ts",
      expandidos: ["arquitectura/contratos/a.cjs"],
    },
    {
      grupo: "guardián (b)",
      archivos: "arquitectura/contratos/b.cjs",
      pruebas: "test/arquitectura/guardian-x.test.ts",
      expandidos: ["arquitectura/contratos/b.cjs"],
    },
    {
      grupo: "guardián (deuda)",
      archivos: "arquitectura/deuda/c.cjs",
      pruebas: "test/arquitectura/guardian-deuda-x.test.ts",
      expandidos: ["arquitectura/deuda/c.cjs"],
    },
  ];
  const planGuardian = (cambios: string[]): Plan =>
    planificar({ cambios, grupos: GRUPOS_CON_GUARDIAN, dependencias: grafo() });

  it.each([
    ["un `.cjs` del guardián", "arquitectura/contratos/a.cjs"],
    ["un dato del guardián", "arquitectura/contratos/datos.json"],
    ["un `.cjs` del control de deuda", "arquitectura/deuda/c.cjs"],
    ["un dato del control de deuda", "arquitectura/deuda/registro.json"],
    ["un auxiliar de pruebas del guardián", "test/arquitectura/guardian-apoyo.ts"],
    ["una prueba del guardián", "test/arquitectura/guardian-x.test.ts"],
  ])("un cambio en %s corre TODOS los grupos del guardián y ninguno de src", (_nombre, archivo) => {
    const p = planGuardian([archivo]);
    expect(p.completo).toBe(false);
    expect(nombres(p)).toEqual(["guardián (a)", "guardián (b)", "guardián (deuda)"]);
    // los archivos son los de cada grupo y con su filtro de pruebas (no se pierde ni se ensancha nada)
    expect(p.grupos).toEqual([
      {
        grupo: "guardián (a)",
        archivos: "arquitectura/contratos/a.cjs",
        pruebas: "test/arquitectura/guardian-x.test.ts",
      },
      {
        grupo: "guardián (b)",
        archivos: "arquitectura/contratos/b.cjs",
        pruebas: "test/arquitectura/guardian-x.test.ts",
      },
      {
        grupo: "guardián (deuda)",
        archivos: "arquitectura/deuda/c.cjs",
        pruebas: "test/arquitectura/guardian-deuda-x.test.ts",
      },
    ]);
  });

  it("un cambio fuera del guardián no corre sus grupos", () => {
    expect(nombres(planGuardian(["src/a/dominio/a.ts"]))).toEqual(["a"]);
    expect(planGuardian(["test/arquitectura/lint.test.ts"])).toMatchObject({
      completo: false,
      grupos: [],
    });
  });

  it("el resto de `arquitectura/` y los archivos del guardián borrados siguen corriendo todo", () => {
    for (const archivo of [
      "arquitectura/lint-web.cjs",
      "arquitectura/lint-sql.cjs",
      "arquitectura/contratos/borrado.cjs",
      "arquitectura/deuda/borrado.cjs",
      "package.json",
    ]) {
      const p = planGuardian([archivo]);
      expect(p.completo, archivo).toBe(true);
      expect(nombres(p), archivo).toEqual(GRUPOS_CON_GUARDIAN.map((g) => g.grupo));
    }
  });

  it("los enlaces no tocan el grafo original ni agregan dependencias a otras pruebas", () => {
    const original = {
      "test/arquitectura/lint.test.ts": [],
      "test/arquitectura/guardian-x.test.ts": [],
    };
    const copia = structuredClone(original);
    const nuevo = conEnlacesDelGuardian(original, CONTRATOS);
    expect(original).toEqual(copia);
    expect(nuevo["test/arquitectura/lint.test.ts"]).toEqual([]);
    expect(nuevo["test/arquitectura/guardian-x.test.ts"]).toEqual(CONTRATOS);
    // solo `test/arquitectura/guardian-*`: una carpeta más adentro o un prefijo distinto no cuentan
    const otros = conEnlacesDelGuardian(
      { "test/arquitectura/x/guardian-y.ts": [], "test/arquitectura/no-guardian-z.ts": [] },
      CONTRATOS,
    );
    expect(otros["test/arquitectura/x/guardian-y.ts"]).toEqual([]);
    expect(otros["test/arquitectura/no-guardian-z.ts"]).toEqual([]);
  });

  it("los archivos del guardián son los de su carpeta y los que el verificador carga, sin el informe generado ni lo que falta", () => {
    const raiz = mkdtempSync(join(tmpdir(), "guardian-plan-"));
    try {
      for (const archivo of [
        "arquitectura/contratos/a.cjs",
        "arquitectura/contratos/sub/datos.json",
        "arquitectura/contratos/informe.json",
        "arquitectura/deuda/c.cjs",
        "arquitectura/deuda/registro.json",
        "arquitectura/deuda/informe.json",
        "arquitectura/evaluar-gate.cjs",
        "arquitectura/lint-sql.cjs",
      ]) {
        mkdirSync(join(raiz, archivo, ".."), { recursive: true });
        writeFileSync(join(raiz, archivo), "{}");
      }
      // una carpeta con nombre de archivo no es un archivo
      mkdirSync(join(raiz, "arquitectura/contratos/carpeta.json"));
      mkdirSync(join(raiz, "arquitectura/deuda/carpeta.json"));
      expect(leerArchivosDelGuardian(raiz)).toEqual([
        "arquitectura/contratos/a.cjs",
        "arquitectura/contratos/sub/datos.json",
        "arquitectura/deuda/c.cjs",
        // `arquitectura/deuda/registro.json` ya NO está: es un dato con lectores medidos (`lecturas-de-datos.json`), no un archivo que todo el guardián lee.
        "arquitectura/evaluar-gate.cjs",
      ]);
    } finally {
      rmSync(raiz, { recursive: true, force: true });
    }
  });

  it("con los archivos reales: cualquier cambio en el guardián alcanza a todos sus archivos mutados", () => {
    const configuracion = { mutate: cargarLosGrupos(RAIZ).mutate };
    const mutadosDelGuardian = expandir(configuracion.mutate.join(","), RAIZ).filter(
      (a) => a.startsWith("arquitectura/contratos/") || a.startsWith("arquitectura/deuda/"),
    );
    expect(mutadosDelGuardian.some((a) => a.startsWith("arquitectura/deuda/"))).toBe(true);
    expect(mutadosDelGuardian.length).toBeGreaterThan(0);

    const archivosDelGuardian = leerArchivosDelGuardian(RAIZ);
    for (const mutado of mutadosDelGuardian) expect(archivosDelGuardian).toContain(mutado);
    expect(archivosDelGuardian.some((a) => a.endsWith("informe.json"))).toBe(false);
    // los datos con lectores medidos (la deuda, el registro de decisiones) NO son archivos del guardián: los planifican sus lectores
    for (const dato of [
      "arquitectura/deuda/registro.json",
      "arquitectura/deuda/configuracion.json",
    ]) {
      expect(archivosDelGuardian).not.toContain(dato);
      expect(esDatoDeclarado(dato, LECTURAS_DE_DATOS), dato).toBe(true);
    }
    // los datos de la carpeta y lo que el verificador carga del árbol también cuentan (el grafo no los ve)
    for (const dato of [
      "arquitectura/contratos/exclusiones.json",
      "arquitectura/evaluar-gate.cjs",
      "arquitectura/reglas.cjs",
    ]) {
      expect(archivosDelGuardian).toContain(dato);
    }

    const grupos = cargarLosGrupos(RAIZ).grupos.map((g) => ({
      ...g,
      expandidos: expandir(g.archivos, RAIZ),
    }));
    // El grafo mínimo que hace falta: cada prueba real del guardián importa a sus auxiliares reales.
    const pruebas = globSync("test/arquitectura/guardian-*.ts", { cwd: RAIZ });
    expect(pruebas.length).toBeGreaterThan(0);
    const auxiliares = pruebas.filter((p) => !p.endsWith(".test.ts"));
    expect(auxiliares.length).toBeGreaterThan(0);
    // Cada prueba del filtro de un grupo ejerce los archivos de ese grupo (como en el grafo real): sin eso, un grupo cuyo filtro no
    // es de `guardian-*` no tendría ninguna prueba que lo alcance y el plan por filtro lo saltearía con razón.
    const delFiltro = globSync("test/arquitectura/*.test.ts", { cwd: RAIZ });
    const ejercidos: Record<string, string[]> = {};
    const delCodigo = (a: string) =>
      a.startsWith("arquitectura/contratos/") || a.startsWith("arquitectura/deuda/");
    // (Un grupo cuyo filtro no es de `guardian-*` no lee `ci.yml` ni los demás archivos del guardián: lo saltearía con razón.)
    const delGuardian = (g: { pruebas?: string }) =>
      (g.pruebas ?? "").split(/\s+/).every((p) => p.startsWith("test/arquitectura/guardian-"));
    for (const g of grupos.filter((g) => g.expandidos.every(delCodigo) && delGuardian(g))) {
      for (const entrada of (g.pruebas ?? "").split(/\s+/).filter(Boolean)) {
        for (const prueba of delFiltro.filter((p) => p.includes(entrada))) {
          ejercidos[prueba] = [...(ejercidos[prueba] ?? auxiliares), ...g.expandidos];
        }
      }
    }
    const dependencias = conEnlacesDelGuardian(
      {
        ...Object.fromEntries(pruebas.map((p) => [p, p.endsWith(".test.ts") ? auxiliares : []])),
        ...ejercidos,
      },
      archivosDelGuardian,
    );
    // Un DEC es dato: no enciende los grupos del guardián en un PR (ver `guardian-en-pr.test.ts`).
    const tocanElGuardian = [...archivosDelGuardian, ...pruebas].filter(
      (a) => !a.startsWith("arquitectura/decisiones/registro/"),
    );
    for (const cambio of tocanElGuardian) {
      // `ci.yml` es una entrada del guardián: sin cambio de contenido en sus jobs de mutación, solo corre el guardián.
      const p = planificar({
        cambios: [cambio],
        grupos,
        dependencias,
        ci: { antes: CI_REAL, despues: CI_REAL },
      });
      expect(p.completo, cambio).toBe(false);
      const corridos = [...new Set(p.grupos.flatMap((g) => g.archivos.split(",").map(archivoDe)))];
      // Un cambio en una PRUEBA solo alcanza a los grupos que la tienen en su filtro (solo esas matan sus mutantes).
      const esperados = cambio.endsWith(".test.ts")
        ? grupos
            // (los grupos con filtro fuera del grafo de juguete no se resuelven y conservan la regla ancha)
            .filter((g) => !delGuardian(g) || (g.pruebas ?? "").split(/\s+/).includes(cambio))
            .flatMap((g) => g.expandidos.map(archivoDe))
            .filter((a) => mutadosDelGuardian.includes(a))
        : mutadosDelGuardian;
      expect(corridos.sort(), cambio).toEqual([...new Set(esperados)].sort());
    }
  });
});

describe("planificador de mutación: archivos grandes repartidos por rango de líneas", () => {
  const RANGOS: Grupo[] = [
    {
      grupo: "grande (primera mitad)",
      archivos: "src/g/dominio/g.ts:1-40",
      expandidos: ["src/g/dominio/g.ts:1-40"],
    },
    {
      grupo: "grande (segunda mitad)",
      archivos: "src/g/dominio/g.ts:41-90",
      expandidos: ["src/g/dominio/g.ts:41-90"],
    },
  ];
  const dependencias = {
    "src/g/dominio/g.ts": [],
    "src/g/dominio/g.test.ts": ["src/g/dominio/g.ts"],
  };

  it("el rango no cambia a qué archivo pertenece la entrada", () => {
    expect(archivoDe("src/g/dominio/g.ts:41-90")).toBe("src/g/dominio/g.ts");
    expect(archivoDe("src/g/dominio/g.ts")).toBe("src/g/dominio/g.ts");
  });

  it("un cambio en el archivo corre TODOS sus rangos, cada uno con su sufijo", () => {
    const p = planificar({ cambios: ["src/g/dominio/g.ts"], grupos: RANGOS, dependencias });
    expect(p.grupos.map((g) => g.archivos)).toEqual([
      "src/g/dominio/g.ts:1-40",
      "src/g/dominio/g.ts:41-90",
    ]);
  });

  it("expandir conserva el rango, resuelve el archivo y respeta las exclusiones", () => {
    expect(expandir("arquitectura/contratos/globs.cjs:1-30", RAIZ)).toEqual([
      "arquitectura/contratos/globs.cjs:1-30",
    ]);
    expect(
      expandir("arquitectura/contratos/g*.cjs:5-9,!arquitectura/contratos/guardian.cjs", RAIZ),
    ).toEqual(["arquitectura/contratos/globs.cjs:5-9"]);
  });
});

describe("grupos de mutación contra la configuración real", () => {
  const { grupos, mutate } = cargarLosGrupos(RAIZ);
  const configuracion = { mutate };
  const base = (entrada: string): string => archivoDe(entrada);

  it("cada archivo de `mutate` está en exactamente un grupo, o repartido por rangos que lo cubren entero", () => {
    const esperados = expandir(configuracion.mutate.join(","), RAIZ);
    const repartidos = grupos.flatMap((g) => expandir(g.archivos, RAIZ));
    const enteros = repartidos.filter((entrada) => entrada === base(entrada));
    const conRango = repartidos.filter((entrada) => entrada !== base(entrada));

    // un archivo entero no aparece dos veces ni a la vez con rangos; el resto de los archivos está completo
    const porArchivo = new Map<string, number[][]>();
    for (const entrada of conRango) {
      const [, desde, hasta] = /:(\d+)-(\d+)$/.exec(entrada) ?? [];
      const rangos = porArchivo.get(base(entrada)) ?? [];
      rangos.push([Number(desde), Number(hasta)]);
      porArchivo.set(base(entrada), rangos);
    }
    expect([...enteros, ...porArchivo.keys()].sort()).toEqual([...esperados].sort());

    for (const [archivo, rangos] of porArchivo) {
      // El original: Stryker le agrega `// @ts-nocheck` a los `.cjs` de `mutate` dentro de su sandbox y corre las líneas.
      const texto = readFileSync(join(RAIZ_ORIGINAL, archivo), "utf8");
      const lineas = texto.split("\n");
      const total = lineas.length - (texto.endsWith("\n") ? 1 : 0);
      rangos.sort((a, b) => (a[0] as number) - (b[0] as number));
      let esperadoDesde = 1;
      for (const [desde, hasta] of rangos as [number, number][]) {
        expect(desde, `${archivo}: el rango empieza donde terminó el anterior`).toBe(esperadoDesde);
        expect(hasta, `${archivo}: el rango termina después de empezar`).toBeGreaterThanOrEqual(
          desde,
        );
        esperadoDesde = hasta + 1;
        // cortar entre sentencias de primer nivel: un mutante que cruza el corte no entraría en ningún rango
        if (desde > 1) {
          const linea = lineas[desde - 1] as string;
          const anterior = lineas[desde - 2] as string;
          expect(linea, `${archivo}:${desde} no empieza una sentencia de primer nivel`).toMatch(
            /^[^\s})\]]/,
          );
          expect(
            anterior.trim() === "" || /^[})\]]/.test(anterior),
            `${archivo}:${desde} corta a mitad de una sentencia`,
          ).toBe(true);
        }
      }
      expect(
        esperadoDesde - 1,
        `${archivo}: los rangos no llegan a la última línea`,
      ).toBeGreaterThanOrEqual(total);
    }
  });

  it("todo grupo trae su filtro de pruebas, y el filtro existe y alcanza alguna prueba", () => {
    // Sin `pruebas` cada mutante corre TODA la suite unitaria: lento y con riesgo de timeout. Es la deuda que
    // cierra esta regla: un grupo nuevo se mide y se acota (ver `minutos` y `pruebas` de los demás grupos).
    expect(grupos.length).toBeGreaterThan(0);
    for (const g of grupos) {
      const entradas = (g.pruebas ?? "").split(" ").filter((e) => e !== "");
      expect(
        entradas.length,
        `${g.grupo}: falta «pruebas» (el filtro de archivos de prueba)`,
      ).toBeGreaterThan(0);
      expect(g.pruebas, `${g.grupo}: «pruebas» con espacios de más`).toBe(entradas.join(" "));
      // vitest filtra por subcadena de la ruta: una entrada con un error de tipeo no falla, solo deja de correr pruebas
      for (const entrada of entradas) {
        expect(existsSync(join(RAIZ, entrada)), `${g.grupo}: «${entrada}» no existe`).toBe(true);
      }
      const alcanzadas = entradas.flatMap((entrada) =>
        entrada.endsWith(".test.ts")
          ? [entrada]
          : globSync(`${entrada}/**/*.test.ts`, { cwd: RAIZ }),
      );
      expect(alcanzadas.length, `${g.grupo}: el filtro no alcanza ninguna prueba`).toBeGreaterThan(
        0,
      );
    }
  });

  it("cada grupo del guardián corre solo con las pruebas del guardián", () => {
    const delGuardian = grupos.filter((g) => g.archivos.includes("arquitectura/contratos/"));
    expect(delGuardian.length).toBeGreaterThan(0);
    for (const g of delGuardian) {
      // sin filtro correría toda la suite por mutante; y solo se admiten los archivos de ese guardián
      expect(g.pruebas, g.grupo).toBeTruthy();
      for (const prueba of (g.pruebas ?? "").split(" ")) {
        expect(prueba, g.grupo).toMatch(/^test\/arquitectura\/guardian-[a-z-]+\.test\.ts$/);
      }
      expect(
        g.archivos.split(",").every((a) => a.startsWith("arquitectura/contratos/")),
        g.grupo,
      ).toBe(true);
    }
  });
});

describe("planificador de mutación: apps/** (las aplicaciones importan de src, nunca al revés)", () => {
  // `apps/**` no es mutado: solo cuenta si una prueba de Node lo importa (el grafo lo ve) o lo lee como texto.
  const dependencias: Record<string, string[]> = {
    "src/a/dominio/a.ts": [],
    "src/a/dominio/a.test.ts": ["src/a/dominio/a.ts"],
    "src/c/dominio/c.ts": [],
    "src/c/dominio/c.test.ts": ["src/c/dominio/c.ts"],
    "apps/web/app/pagina.tsx": ["src/a/dominio/a.ts"],
    "apps/web/app/suelta.tsx": [],
    "apps/web/ui/tokens.css": [],
    "apps/web/ui/Boton.module.css": [],
    // una prueba de Chromium (proyecto `componentes`): importa una pantalla pero la mutación no la corre
    "apps/web/ui/boton.test.tsx": ["apps/web/app/pagina.tsx"],
    "apps/web/ui/tokens.test.ts": ["apps/web/app/pagina.tsx"],
    // pruebas de Node
    "test/web/pantalla.test.ts": ["apps/web/app/pagina.tsx"],
    "test/web/contraste.test.ts": ["src/c/dominio/c.ts"],
    "test/integracion/global.ts": [],
  };
  const lecturas = { "test/web/contraste.test.ts": ["apps/web/ui/tokens.css"] };
  // El grupo «a» corre `test/web/pantalla.test.ts` además de lo suyo: sin eso el plan por filtro no lo alcanzaría por la pantalla.
  const GRUPOS_APPS: Grupo[] = GRUPOS.map((g) =>
    g.grupo === "a" ? { ...g, pruebas: "src/a test/web/pantalla" } : g,
  );
  const enApps = (cambios: string[], ci?: Ci): Plan =>
    planificar({ cambios, grupos: GRUPOS_APPS, dependencias, lecturas, ...(ci ? { ci } : {}) });

  it.each([
    ["una pantalla que ninguna prueba importa", "apps/web/app/suelta.tsx"],
    ["una hoja de estilos que ninguna prueba lee", "apps/web/ui/Boton.module.css"],
    ["un archivo de apps/ que ya no existe (no está en el grafo)", "apps/web/app/borrada.tsx"],
    ["un archivo nuevo de apps/ que ninguna prueba importa", "apps/plataforma/pantallas/nueva.tsx"],
    ["un vercel.json de la app", "apps/web/vercel.json"],
    ["un documento de la app", "apps/web/PRIMER-DESPLIEGUE.md"],
  ])("un cambio en %s no corre ningún grupo", (_nombre, archivo) => {
    expect(enApps([archivo])).toMatchObject({ completo: false, grupos: [] });
  });

  it("varios archivos de apps/ que ninguna prueba alcanza tampoco corren nada, ni siquiera junto a un .md", () => {
    const p = enApps(["apps/web/app/suelta.tsx", "apps/web/ui/Boton.module.css", "README.md"]);
    expect(p).toMatchObject({ completo: false, grupos: [] });
  });

  it("si una prueba de Node importa el archivo de apps/, corren los grupos de lo que esa prueba ejercita", () => {
    // test/web/pantalla.test.ts -> pagina.tsx -> a.ts: un cambio en la pantalla puede cambiar un resultado sobre a.ts
    expect(nombresDe(enApps(["apps/web/app/pagina.tsx"]))).toEqual(["a"]);
  });

  it("si una prueba de Node lo lee como texto (LECTURAS_DE_APPS), corren los grupos de lo que esa prueba ejercita", () => {
    expect(nombresDe(enApps(["apps/web/ui/tokens.css"]))).toEqual(["c"]);
    // y un cambio en otro archivo de apps/ no alcanza a esa prueba
    expect(enApps(["apps/web/ui/Boton.module.css"]).grupos).toEqual([]);
  });

  it("las pruebas de apps/ (proyecto `componentes`, Chromium) no cuentan: la mutación no las corre", () => {
    // si contaran, boton.test.tsx / tokens.test.ts llevarían el cambio de pagina.tsx hasta `a`; ya llega por pantalla.test.ts,
    // así que se prueba con un archivo que SOLO ellas importan
    const solo = {
      ...dependencias,
      "apps/web/app/solo-chromium.tsx": ["src/c/dominio/c.ts"],
      "apps/web/ui/otro.test.ts": ["apps/web/app/solo-chromium.tsx"],
    };
    const p = planificar({
      cambios: ["apps/web/app/solo-chromium.tsx"],
      grupos: GRUPOS,
      dependencias: solo,
      lecturas,
    });
    expect(p).toMatchObject({ completo: false, grupos: [] });
  });

  it.each([
    ["package.json de una app", "apps/web/package.json"],
    ["package.json de la consola", "apps/plataforma/package.json"],
    ["tsconfig de una app", "apps/web/tsconfig.json"],
    ["un tsconfig de la consola con otro nombre", "apps/plataforma/tsconfig.build.json"],
  ])("la configuración (%s) corre todos los grupos completos", (_nombre, archivo) => {
    const p = enApps([archivo]);
    expect(p.completo).toBe(true);
    expect(nombresDe(p)).toEqual(["a", "b", "c"]);
  });

  it("lo desconocido gana: un archivo de apps/ sin alcance junto a uno fuera del grafo corre todo", () => {
    expect(enApps(["apps/web/app/suelta.tsx", "tsconfig.json"]).completo).toBe(true);
    expect(enApps(["apps/web/app/suelta.tsx", "src/a/dominio/borrado.ts"]).completo).toBe(true);
  });

  it("un cambio en apps/ junto a uno en src/ corre lo de src/ y lo que las pruebas de apps/ alcanzan", () => {
    expect(nombresDe(enApps(["apps/web/app/suelta.tsx", "src/c/dominio/c.ts"]))).toEqual(["c"]);
  });

  it("una prueba que lee archivos de src/ como texto (sin importarlos) se alcanza por su lectura declarada", () => {
    const lee = "src/a/dominio/lee-como-texto.test.ts";
    const afectadasPor = (declaradas: Record<string, string[]>) => {
      let visto: Set<string> | undefined;
      planificar({
        cambios: ["src/c/dominio/c.ts"],
        grupos: GRUPOS_APPS,
        dependencias: { ...dependencias, [lee]: [] },
        lecturas: declaradas,
        observar: (v: { afectadas: Map<string, Set<string>> }) =>
          void (visto = new Set(v.afectadas.keys())),
      } as never);
      return visto;
    };
    expect(afectadasPor({ [lee]: ["src/**"] })?.has(lee)).toBe(true);
    expect(afectadasPor({ [lee]: ["src/c/**"] })?.has(lee)).toBe(true);
    expect(afectadasPor({ [lee]: ["src/otro/**"] })?.has(lee)).toBe(false);
    expect(afectadasPor({})?.has(lee)).toBe(false);
  });

  it("las lecturas declaradas apuntan a pruebas y a archivos que existen", () => {
    for (const [prueba, patrones] of Object.entries(LECTURAS_DE_APPS)) {
      expect(existsSync(join(RAIZ, prueba)), prueba).toBe(true);
      expect(patrones.length, prueba).toBeGreaterThan(0);
      for (const patron of patrones) {
        expect(patron, prueba).toMatch(/^(apps|src)\//);
        expect(globSync(patron, { cwd: RAIZ }).length, `${prueba}: ${patron}`).toBeGreaterThan(0);
      }
    }
  });

  it("ningún archivo de src/ ni de scripts/ importa una aplicación (la premisa de saltear apps/)", () => {
    // La regla de arquitectura `src-sin-apps` lo exige con dependency-cruiser; esto es un chequeo barato del mismo hecho.
    const ARCHIVOS = [
      ...globSync("src/**/*.{ts,tsx}", { cwd: RAIZ }),
      ...globSync("scripts/**/*.{ts,mjs}", { cwd: RAIZ }),
      ...globSync("arquitectura/**/*.cjs", { cwd: RAIZ }),
    ];
    const IMPORTA_APPS = /(?:from\s+|import\s*\(\s*|require\s*\(\s*)["'](?:[./]*\/)?apps\//;
    const infractores = ARCHIVOS.filter((a) =>
      IMPORTA_APPS.test(readFileSync(join(RAIZ, a), "utf8")),
    );
    expect(infractores).toEqual([]);
  });

  it("toda prueba que lee archivos de apps/ está declarada en LECTURAS_DE_APPS (o explicada como que no los lee de verdad)", () => {
    // Las del guardián arman árboles VIRTUALES con nombres `apps/...` y leen del árbol real solo `arquitectura/`,
    // `ci.yml` y `package.json`; el repositorio real (`git ls-files`) no está disponible dentro del sandbox de Stryker.
    const NO_LEEN_APPS_REALES = [
      /^test\/arquitectura\/guardian-[^/]+\.ts$/,
      // Esta misma prueba: grafos de juguete con nombres `apps/...`; del árbol real solo lista nombres de archivo.
      /^test\/arquitectura\/planificar-mutacion\.test\.ts$/,
      // El registro de relajaciones: usa nombres `apps/web/ui/...` de juguete y del árbol real solo lista los archivos que expanden los grupos de mutación (no lee su contenido).
      /^test\/arquitectura\/relajaciones-de-pruebas\.test\.ts$/,
      // El generador de fichas de pantalla: crea un `page.tsx` de juguete bajo un `apps/web/...` DENTRO de un repositorio temporal
      // (nunca el real) solo para que `existsSync`/`readdirSync` lo encuentren; nunca lee su contenido como texto.
      /^test\/arquitectura\/generar-ficha-de-pantalla\.test\.ts$/,
      // La explicabilidad del plan: grafos de juguete con nombres `apps/...`; del disco solo lee el resumen que ella misma escribe en un directorio temporal.
      /^test\/arquitectura\/explicar-plan\.test\.ts$/,
    ];
    const LECTURA_DE_ARCHIVOS =
      /\b(readFileSync|readdirSync|readdir|globSync|existsSync|statSync|lstatSync|readFile|opendirSync|cpSync|copyFileSync)\b/;
    const candidatas = [
      ...globSync("test/**/*.{ts,tsx}", { cwd: RAIZ }),
      ...globSync("src/**/*.{test.ts,test.tsx}", { cwd: RAIZ }),
    ].filter((archivo) => {
      const texto = readFileSync(join(RAIZ, archivo), "utf8");
      return /\bapps\//.test(texto) && LECTURA_DE_ARCHIVOS.test(texto);
    });
    const sinDeclarar = candidatas.filter(
      (a) => !(a in LECTURAS_DE_APPS) && !NO_LEEN_APPS_REALES.some((patron) => patron.test(a)),
    );
    expect(
      sinDeclarar,
      "estas pruebas mencionan `apps/` y leen archivos: si leen archivos de apps/ como texto, declaralas en LECTURAS_DE_APPS (arquitectura/lecturas-de-apps.json)",
    ).toEqual([]);
  });
});

const nombresDe = (p: Plan) => p.grupos.map((g) => g.grupo);

describe("planificador de mutación: ci.yml", () => {
  // Un ci.yml mínimo con el estilo de Prettier: cabecera, jobs ajenos a la mutación y los jobs de mutación.
  const CI = [
    "name: CI",
    "",
    "on:",
    "  push:",
    "    branches: [main]",
    "",
    "permissions:",
    "  contents: read",
    "",
    "jobs:",
    "  estatico:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - run: npm run lint",
    "",
    "  pruebas:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - run: npm test",
    "",
    "  mutacion-plan:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - run: node arquitectura/planificar-mutacion.cjs",
    "",
    "  mutacion:",
    "    needs: mutacion-plan",
    "    runs-on: ubuntu-latest",
    "    timeout-minutes: 90",
    "    steps:",
    "      - run: npx stryker run",
    "",
    "  gate:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - run: node arquitectura/evaluar-gate.cjs",
    "",
  ].join("\n");
  const cambiando = (de: string, a: string): Ci => {
    expect(CI.split(de).length - 1, `«${de}» tiene que aparecer una vez`).toBe(1);
    return { antes: CI, despues: CI.replace(de, a) };
  };

  describe("qué cambios obligan a mutar todo", () => {
    it.each([
      [
        "el comando de Stryker (job mutacion)",
        "npx stryker run",
        "npx stryker run --concurrency 1",
      ],
      ["el timeout del job mutacion", "timeout-minutes: 90", "timeout-minutes: 80"],
      ["el plan (job mutacion-plan)", "planificar-mutacion.cjs", "otro.cjs"],
      ["los eventos (cabecera)", "branches: [main]", "branches: [main, otra]"],
      ["los permisos (cabecera)", "contents: read", "contents: write"],
      ["un comentario de la cabecera", "name: CI", "name: CI # nuevo"],
    ])("%s", (_nombre, de, a) => {
      expect(cambioDeCiAfecta(cambiando(de, a), JOBS_AJENOS_A_LA_MUTACION)).toBe(true);
    });

    it("un job NUEVO que no figura entre los ajenos (ni renombrado): ante la duda, mutar todo", () => {
      const nuevo = {
        antes: CI,
        despues: CI.replace("  gate:\n", "  e2e:\n    runs-on: ubuntu-latest\n\n  gate:\n"),
      };
      expect(cambioDeCiAfecta(nuevo, JOBS_AJENOS_A_LA_MUTACION)).toBe(true);
      const renombrado = { antes: CI, despues: CI.replace("  mutacion:\n", "  mutacion-v2:\n") };
      expect(cambioDeCiAfecta(renombrado, JOBS_AJENOS_A_LA_MUTACION)).toBe(true);
    });

    it("quitar el job de mutación", () => {
      const sin = { antes: CI, despues: CI.replace(/ {2}mutacion:\n(?: {4}.*\n)+\n/, "") };
      expect(sin.despues).not.toBe(CI);
      expect(cambioDeCiAfecta(sin, JOBS_AJENOS_A_LA_MUTACION)).toBe(true);
    });

    it.each([
      ["no hay versión anterior", { antes: null, despues: CI }],
      ["no hay versión nueva", { antes: CI, despues: null }],
      ["no se pasó el contenido", undefined],
      ["la versión nueva no tiene `jobs:`", { antes: CI, despues: "name: CI\n" }],
      [
        "la versión anterior no se entiende (job duplicado)",
        { antes: CI + "  gate:\n    runs-on: x\n", despues: CI },
      ],
      [
        "usa anclas de YAML (un job ajeno podría traer el cuerpo de uno de mutación)",
        {
          antes: CI,
          despues: CI.replace(
            "      - run: npm test\n",
            "      - run: npm test\n    env: &comun\n",
          ),
        },
      ],
      [
        "usa alias de YAML",
        {
          antes: CI,
          despues: CI.replace(
            "      - run: npm test\n",
            "      - run: npm test\n    env: *comun\n",
          ),
        },
      ],
    ])("si %s", (_nombre, ci) => {
      expect(cambioDeCiAfecta(ci as Ci | undefined, JOBS_AJENOS_A_LA_MUTACION)).toBe(true);
    });
  });

  describe("qué cambios NO obligan a mutar todo", () => {
    it.each([
      ["el job estatico", "npm run lint", "npm run lint && npm run format:check"],
      ["el job pruebas", "      - run: npm test", "      - run: npm test -- --bail"],
      ["el gate", "evaluar-gate.cjs", "evaluar-gate.cjs # nada"],
    ])("un cambio solo en %s", (_nombre, de, a) => {
      expect(cambioDeCiAfecta(cambiando(de, a), JOBS_AJENOS_A_LA_MUTACION)).toBe(false);
    });

    it("un job ajeno nuevo (web, componentes…) o quitado", () => {
      for (const id of ["web", "componentes", "seguridad"]) {
        expect(JOBS_AJENOS_A_LA_MUTACION).toContain(id);
        const nuevo = {
          antes: CI,
          despues: CI.replace("  gate:\n", `  ${id}:\n    runs-on: ubuntu-latest\n\n  gate:\n`),
        };
        expect(cambioDeCiAfecta(nuevo, JOBS_AJENOS_A_LA_MUTACION), id).toBe(false);
        expect(
          cambioDeCiAfecta({ antes: nuevo.despues, despues: CI }, JOBS_AJENOS_A_LA_MUTACION),
          id,
        ).toBe(false);
      }
    });

    it("sin ninguna diferencia, o solo líneas en blanco al final", () => {
      expect(cambioDeCiAfecta({ antes: CI, despues: CI }, JOBS_AJENOS_A_LA_MUTACION)).toBe(false);
      expect(cambioDeCiAfecta({ antes: CI, despues: `${CI}\n\n` }, JOBS_AJENOS_A_LA_MUTACION)).toBe(
        false,
      );
      expect(
        cambioDeCiAfecta(
          { antes: CI.replaceAll("\n", "\r\n"), despues: CI },
          JOBS_AJENOS_A_LA_MUTACION,
        ),
      ).toBe(false);
    });

    it("el ci.yml real se entiende, y sus jobs de mutación no están entre los ajenos", () => {
      const real = partirCi(CI_REAL);
      expect(real).not.toBeNull();
      const ids = [...(real?.jobs.keys() ?? [])];
      expect(ids).toEqual(
        expect.arrayContaining(["estatico", "mutacion-plan", "mutacion", "gate", "estabilidad"]),
      );
      for (const id of ["mutacion-plan", "mutacion"]) {
        expect(JOBS_AJENOS_A_LA_MUTACION, id).not.toContain(id);
      }
      // todo job ajeno existe de verdad (la lista no queda vieja) y el real es entendible por el planificador
      for (const id of JOBS_AJENOS_A_LA_MUTACION) expect(ids, id).toContain(id);
    });
  });

  describe("el plan con un cambio en ci.yml", () => {
    const CIGRAFO = ".github/workflows/ci.yml";
    const dependencias = {
      ...DEPENDENCIAS,
      "test/arquitectura/guardian-x.test.ts": [] as string[],
    };
    const CONTRATOS = ["arquitectura/contratos/a.cjs", CIGRAFO];
    const grafo = conEnlacesDelGuardian(dependencias, CONTRATOS);
    const grupos: Grupo[] = [
      ...GRUPOS,
      {
        grupo: "guardián (a)",
        archivos: "arquitectura/contratos/a.cjs",
        pruebas: "test/arquitectura/guardian-x.test.ts",
        expandidos: ["arquitectura/contratos/a.cjs"],
      },
    ];
    const conCi = (ci: Ci | undefined): Plan =>
      planificar({ cambios: [CIGRAFO], grupos, dependencias: grafo, ...(ci ? { ci } : {}) });

    it("un cambio en jobs ajenos corre solo el guardián, cuyas pruebas leen ci.yml, y ningún grupo de src", () => {
      const p = conCi(cambiando("npm run lint", "npm run lint && npm run format:check"));
      expect(p.completo).toBe(false);
      expect(nombresDe(p)).toEqual(["guardián (a)"]);
    });

    it("un cambio en el job de mutación o en la cabecera corre TODOS los grupos completos", () => {
      for (const ci of [
        cambiando("npx stryker run", "npx stryker run --concurrency 1"),
        cambiando("contents: read", "contents: write"),
      ]) {
        const p = conCi(ci);
        expect(p.completo).toBe(true);
        expect(nombresDe(p)).toEqual(grupos.map((g) => g.grupo));
      }
    });

    it("sin el contenido de las dos versiones corre todo (fail-closed, como antes)", () => {
      expect(conCi(undefined).completo).toBe(true);
      expect(conCi({ antes: null, despues: CI }).completo).toBe(true);
    });

    it("aunque el grafo ya conozca ci.yml, un cambio que afecta nunca se trata como un nodo más", () => {
      expect(conCi(cambiando("timeout-minutes: 90", "timeout-minutes: 10")).completo).toBe(true);
    });

    it("junto a otro cambio, el más amplio manda", () => {
      const p = planificar({
        cambios: [CIGRAFO, "package.json"],
        grupos,
        dependencias: grafo,
        ci: cambiando("npm run lint", "npm run lint # x"),
      });
      expect(p.completo).toBe(true);
    });

    it("los workflows que ninguna prueba lee (codeql, gate-rapido) no corren nada; un workflow con lectores medidos (migrar.yml) corre solo lo de sus lectores y lo que no se explica (CODEOWNERS) sigue corriendo todo", () => {
      for (const ignorable of [
        ".github/workflows/codeql.yml",
        ".github/workflows/gate-rapido.yml",
      ]) {
        expect(plan([ignorable]), ignorable).toMatchObject({ completo: false, grupos: [] });
      }
      // migrar.yml lo leen pruebas medidas (`lecturas-de-datos.json`): ya no es «lo que el grafo no explica»; en este grafo de juguete esas pruebas no existen
      expect(plan([".github/workflows/migrar.yml"]).completo).toBe(false);
      expect(plan([".github/CODEOWNERS"]).completo).toBe(true);
    });
  });
});

describe("planificador de mutación: orden por duración descendente", () => {
  const g = (grupo: string, minutos?: number): Grupo => ({
    grupo,
    archivos: `src/${grupo}/dominio/*.ts`,
    expandidos: [`src/${grupo}/dominio/${grupo}.ts`],
    ...(minutos === undefined ? {} : { minutos }),
  });
  const deps: Record<string, string[]> = {
    "src/x/dominio/x.ts": [],
    "src/y/dominio/y.ts": [],
    "src/z/dominio/z.ts": [],
    "src/w/dominio/w.ts": [],
    "src/v/dominio/v.ts": [],
  };
  const grupos = [g("x", 3.2), g("y", 26.4), g("z", 3.2), g("w", 13.9), g("v")];
  const ordenados = ["v", "y", "w", "x", "z"];

  it("el más lento primero; los empates conservan el orden del archivo; el que no tiene duración, primero", () => {
    expect(ordenarPorDuracion(grupos).map((x) => x.grupo)).toEqual(ordenados);
  });

  it("no cambia la entrada ni pierde ni duplica grupos", () => {
    const copia = structuredClone(grupos);
    const salida = ordenarPorDuracion(grupos);
    expect(grupos).toEqual(copia);
    expect(salida).toHaveLength(grupos.length);
    expect(new Set(salida.map((x) => x.grupo)).size).toBe(grupos.length);
  });

  it("un plan completo (por lo desconocido) sale en ese orden y con los mismos grupos", () => {
    const p = planificar({ cambios: ["tsconfig.json"], grupos, dependencias: deps });
    expect(p.completo).toBe(true);
    expect(p.grupos.map((x) => x.grupo)).toEqual(ordenados);
  });

  it("un plan parcial (por el grafo) también sale ordenado, sin cambiar cuáles corren", () => {
    const cambios = ["src/x/dominio/x.ts", "src/y/dominio/y.ts", "src/z/dominio/z.ts"];
    const p = planificar({ cambios, grupos, dependencias: deps });
    expect(p.grupos.map((x) => x.grupo)).toEqual(["y", "x", "z"]);
    // mismo conjunto que sin ordenar
    const sinMinutos = grupos.map((x) => ({
      grupo: x.grupo,
      archivos: x.archivos,
      expandidos: x.expandidos,
    }));
    const q = planificar({ cambios, grupos: sinMinutos, dependencias: deps });
    expect(new Set(q.grupos.map((x) => x.grupo))).toEqual(new Set(p.grupos.map((x) => x.grupo)));
  });

  it("con las duraciones reales: todos los grupos declaran su duración y el plan completo sale de mayor a menor", () => {
    const reales = cargarLosGrupos(RAIZ).grupos.map((x) => ({
      ...x,
      expandidos: expandir(x.archivos, RAIZ),
    }));
    for (const x of reales) {
      expect(
        typeof x.minutos === "number" && x.minutos > 0,
        `${x.grupo}: falta «minutos» (duración medida en main, en minutos)`,
      ).toBe(true);
    }
    const p = planificar({ cambios: ["tsconfig.json"], grupos: reales, dependencias: {} });
    expect(p.completo).toBe(true);
    expect(p.grupos).toHaveLength(reales.length);
    const minutosDe = new Map(reales.map((x) => [x.grupo, x.minutos ?? 0]));
    const secuencia = p.grupos.map((x) => minutosDe.get(x.grupo) ?? 0);
    expect(secuencia).toEqual([...secuencia].sort((a, b) => b - a));
    expect(new Set(p.grupos.map((x) => x.grupo)).size).toBe(reales.length);
  });
});

describe("planificador: cuándo se repite la integración (Estabilidad x12)", () => {
  // Regla del dueño (2026-11-07): en un PR corre SOLO si el cambio toca pruebas de integración, persistencia,
  // migraciones, las reglas SQL o workflows; ante lo que no se puede explicar, corre (fail-closed).
  const dependencias: Record<string, string[]> = {
    "src/a/dominio/a.ts": [],
    "src/a/dominio/a.test.ts": ["src/a/dominio/a.ts"],
    "src/modulos/b/persistencia/b.ts": ["src/a/dominio/a.ts"],
    "src/modulos/b/aplicacion/servicio.ts": ["src/modulos/b/persistencia/b.ts"],
    "src/adaptadores/postgres/pool.ts": [],
    "src/adaptadores/pdf/pdf.ts": [],
    "src/solo-unidad/s.ts": [],
    "src/solo-unidad/s.test.ts": ["src/solo-unidad/s.ts"],
    "src/huerfano.ts": [],
    "test/integracion/global.ts": [],
    "test/integracion/b.test.ts": [
      "src/modulos/b/aplicacion/servicio.ts",
      "src/a/dominio/a.ts",
      "apps/web/app/importada.tsx",
    ],
    "test/web/pantalla.test.ts": ["apps/web/app/pagina.tsx"],
    "apps/web/app/pagina.tsx": ["src/solo-unidad/s.ts"],
    "apps/web/app/importada.tsx": [],
    "apps/web/app/suelta.tsx": [],
    "arquitectura/contratos/guardian.cjs": [],
    "arquitectura/lint-sql.cjs": [],
    "arquitectura/lint-web.cjs": [],
    // Conocidos por el grafo a propósito: así solo la lista DISPARAN_ESTABILIDAD (y no el «desconocido corre») los hace correr,
    // y quitar un patrón de la lista hace fallar su caso.
    "migraciones/0009_algo.sql": [],
    "scripts/migrar-base.ts": [],
    ".github/workflows/ci.yml": [],
    ".github/workflows/migrar.yml": [],
    "test/integracion/nuevo-auxiliar.ts": [],
    "test/integracion/borrada.test.ts": [],
    "src/modulos/c/persistencia/nueva.ts": [],
  };
  const e = (cambios: string[]) => planificarEstabilidad({ cambios, dependencias });

  it.each([
    ["una prueba de integración", "test/integracion/b.test.ts"],
    ["lo que vitest carga antes de todo", "test/integracion/global.ts"],
    ["un auxiliar nuevo de la integración", "test/integracion/nuevo-auxiliar.ts"],
    ["una prueba de integración borrada", "test/integracion/borrada.test.ts"],
    ["la persistencia de un módulo", "src/modulos/b/persistencia/b.ts"],
    [
      "la persistencia de un módulo (archivo nuevo, fuera del grafo)",
      "src/modulos/c/persistencia/nueva.ts",
    ],
    ["el adaptador de Postgres", "src/adaptadores/postgres/pool.ts"],
    ["una migración", "migraciones/0009_algo.sql"],
    ["las reglas SQL", "arquitectura/lint-sql.cjs"],
    ["un script (algunos los lanza la integración como proceso aparte)", "scripts/migrar-base.ts"],
    ["el workflow principal", ".github/workflows/ci.yml"],
    ["el workflow de migración", ".github/workflows/migrar.yml"],
    ["un workflow nuevo", ".github/workflows/nuevo.yml"],
    ["la configuración de vitest (fuera del grafo)", "vitest.config.ts"],
    ["las dependencias", "package.json"],
    ["el lockfile", "package-lock.json"],
    ["el tsconfig", "tsconfig.json"],
    ["un archivo de src/ borrado (no está en el grafo)", "src/borrado.ts"],
    ["la configuración de una app", "apps/web/package.json"],
    ["un archivo cualquiera fuera del grafo", "neon.ts"],
  ])("corre si cambia %s", (_nombre, archivo) => {
    expect(e([archivo]).corre, archivo).toBe(true);
  });

  it.each([
    ["documentación", "README.md"],
    ["dependabot", ".github/dependabot.yml"],
    ["el CODEOWNERS (ajeno explícito)", ".github/CODEOWNERS"],
    ["otros workflows (codeql, gate rápido)", ".github/workflows/codeql.yml"],
    [
      "un servicio de aplicación que una prueba de integración ejercita",
      "src/modulos/b/aplicacion/servicio.ts",
    ],
    ["un dominio que una prueba de integración ejercita", "src/a/dominio/a.ts"],
    ["otro adaptador (no es el de Postgres)", "src/adaptadores/pdf/pdf.ts"],
    ["una pantalla que una prueba de integración importa", "apps/web/app/importada.tsx"],
    ["una pantalla que ninguna prueba alcanza", "apps/web/app/suelta.tsx"],
    ["un archivo de src/ que solo alcanzan pruebas de unidad", "src/solo-unidad/s.ts"],
    ["una prueba de unidad", "src/solo-unidad/s.test.ts"],
    ["un archivo de src/ que nadie importa", "src/huerfano.ts"],
    ["el código del guardián", "arquitectura/contratos/guardian.cjs"],
    ["otra regla de arquitectura (no la de SQL)", "arquitectura/lint-web.cjs"],
  ])("NO corre si solo cambia %s", (_nombre, archivo) => {
    expect(e([archivo]).corre, archivo).toBe(false);
  });

  it("lo desconocido gana: un cambio inocuo junto a uno que dispara, o a uno desconocido, corre", () => {
    expect(e(["README.md", "src/modulos/b/persistencia/b.ts"]).corre).toBe(true);
    expect(e(["apps/web/app/suelta.tsx", "tsconfig.json"]).corre).toBe(true);
    expect(e(["src/solo-unidad/s.ts", "migraciones/0009_algo.sql"]).corre).toBe(true);
  });

  it("un PR sin ningún cambio (por ejemplo, solo ignorables) no la repite", () => {
    expect(e([]).corre).toBe(false);
    expect(e(["README.md", ".gitleaks.toml", "skills-lock.json"]).corre).toBe(false);
  });
});

describe("planificador de mutación: el registro de decisiones (arquitectura/decisiones/registro/DEC-NNNN.json)", () => {
  // Qué previene: un PR que solo suma una decisión (cada PR de las sesiones suma una) corría los ~97 grupos porque el grafo no conoce el JSON
  // («que el grafo de importaciones no explica»): 17 de 33 planes de PR del 13 al 15/11/2026, ~520 min de máquina cada uno, y repetía la integración.
  // Grafo de juguete: lectores del registro (una prueba del registro, una del guardián), una prueba de arquitectura que NO lo lee, y tres grupos.
  const REGISTRO = ["arquitectura/decisiones/registro/DEC-0001.json"];
  const DEC_NUEVA = "arquitectura/decisiones/registro/DEC-0002.json";
  const BASE: Record<string, string[]> = {
    "arquitectura/decisiones/decisiones.cjs": [],
    "arquitectura/contratos/guardian.cjs": [],
    "src/ajeno/dominio/ajeno.ts": [],
    "src/ajeno/dominio/ajeno.test.ts": ["src/ajeno/dominio/ajeno.ts"],
    "test/arquitectura/decisiones-control.test.ts": ["arquitectura/decisiones/decisiones.cjs"],
    "test/arquitectura/guardian-nucleo.test.ts": ["arquitectura/contratos/guardian.cjs"],
    "test/arquitectura/lint.test.ts": ["src/ajeno/dominio/ajeno.ts"],
  };
  const GRUPOS_REGISTRO: Grupo[] = [
    {
      grupo: "decisiones",
      archivos: "arquitectura/decisiones/decisiones.cjs",
      expandidos: ["arquitectura/decisiones/decisiones.cjs"],
    },
    {
      grupo: "guardián",
      archivos: "arquitectura/contratos/guardian.cjs",
      expandidos: ["arquitectura/contratos/guardian.cjs"],
    },
    {
      grupo: "ajeno",
      archivos: "src/ajeno/dominio/*.ts",
      expandidos: ["src/ajeno/dominio/ajeno.ts"],
    },
  ];
  const grafo = (registro: string[]) =>
    conEnlacesDelGuardian(BASE, ["arquitectura/contratos/guardian.cjs", ...registro]);
  const corre = (cambios: string[], registro: string[] = [...REGISTRO, DEC_NUEVA]) =>
    planificar({ cambios, grupos: GRUPOS_REGISTRO, dependencias: grafo(registro) });

  it("un PR que solo agrega una decisión no corre ni el guardián ni todos (son los grupos del guardián, que en un PR dependen de tocarlo)", () => {
    const p = corre([DEC_NUEVA]);
    expect(p.completo).toBe(false);
    expect(nombres(p)).toEqual([]);
    expect(p.motivo).not.toContain("no explica");
  });

  it("si el PR toca además código, corre lo que ese código alcanza (la decisión no suma ni resta)", () => {
    expect(nombres(corre(["src/ajeno/dominio/ajeno.ts"]))).toEqual(["ajeno"]);
    expect(nombres(corre(["src/ajeno/dominio/ajeno.ts", DEC_NUEVA]))).toEqual(["ajeno"]);
  });

  it("una decisión BORRADA (ya no existe en disco, no es un nodo) corre todo", () => {
    const p = planificar({
      cambios: [DEC_NUEVA],
      grupos: GRUPOS_REGISTRO,
      dependencias: grafo(REGISTRO),
      borrados: [DEC_NUEVA],
    });
    expect(p.completo).toBe(true);
    expect(nombres(p).sort()).toEqual(["ajeno", "decisiones", "guardián"]);
  });

  it("un dato con lectores medidos (la cuota, los archivos sensibles) ya no corre todo: corre solo lo de sus lectores", () => {
    for (const archivo of [
      "arquitectura/decisiones/cuota.json",
      "arquitectura/decisiones/archivos-sensibles.json",
    ]) {
      expect(corre([archivo]).completo, archivo).toBe(false);
    }
  });

  it("lo que NO es un dato declarado de esa carpeta sigue corriendo todo (fail-closed): un archivo fuera de lo medido", () => {
    for (const archivo of [
      "arquitectura/otra-cosa-nueva.json",
      "arquitectura/decisiones/notas.txt",
      "arquitectura/mutacion/cantidad.json",
    ]) {
      expect(corre([archivo]).completo, archivo).toBe(true);
    }
  });

  it("una prueba de arquitectura que no lee el registro no entra: su grupo no corre por una decisión sola", () => {
    expect(nombres(corre([DEC_NUEVA]))).not.toContain("ajeno");
  });

  it("la integración (Estabilidad x12) no se repite por una decisión sola, y sí si el PR toca la base", () => {
    const dependencias = grafo([...REGISTRO, DEC_NUEVA]);
    expect(planificarEstabilidad({ cambios: [DEC_NUEVA], dependencias }).corre).toBe(false);
    expect(
      planificarEstabilidad({ cambios: [DEC_NUEVA, "migraciones/0099_x.sql"], dependencias }).corre,
    ).toBe(true);
    expect(
      planificarEstabilidad({ cambios: ["arquitectura/lecturas-de-apps.json"], dependencias })
        .corre,
    ).toBe(true);
  });

  it("el árbol real: las decisiones son datos con lectores medidos y no archivos del guardián (todas con la forma DEC-NNNN.json o DEC-FAM-NNN.json)", () => {
    expect(
      leerArchivosDelGuardian(RAIZ).filter((a) =>
        a.startsWith("arquitectura/decisiones/registro/"),
      ),
    ).toEqual([]);
    const reales = globSync("arquitectura/decisiones/registro/*", { cwd: RAIZ });
    expect(reales.length).toBeGreaterThan(100);
    for (const archivo of reales) {
      expect(esDatoDeclarado(archivo, LECTURAS_DE_DATOS), archivo).toBe(true);
      expect(archivo).toMatch(
        /^arquitectura\/decisiones\/registro\/DEC-(?:\d{4}|[A-Z]{2,4}-\d{3})\.json$/,
      );
    }
  });

  // Quién lee el registro: las pruebas que, con el mapa del guardián, quedan dependiendo de una decisión.
  const leeElRegistro = (ruta: string) =>
    conEnlacesDelGuardian({ [ruta]: [] }, REGISTRO)[ruta]?.includes(REGISTRO[0] as string) === true;

  it("lo leen las pruebas del guardián, del registro, del nombre del producto, de los grupos y del planificador; no las demás", () => {
    for (const ruta of [
      "test/arquitectura/guardian-nucleo.test.ts",
      "test/arquitectura/decisiones-control.test.ts",
      "test/arquitectura/decisiones-apoyo.ts",
      "test/arquitectura/nombre-del-producto.test.ts",
      "test/arquitectura/grupos-de-mutacion.test.ts",
      "test/arquitectura/planificar-mutacion.test.ts",
    ]) {
      expect(leeElRegistro(ruta), ruta).toBe(true);
    }
    for (const ruta of [
      "test/arquitectura/lint.test.ts",
      "test/arquitectura/reglas.test.ts",
      "src/composicion/cadenas-de-confianza-de-arca.test.ts",
    ]) {
      expect(leeElRegistro(ruta), ruta).toBe(false);
    }
  });

  // El hueco que no se puede cerrar del todo: una prueba NUEVA de test/arquitectura que recorra el repo y lea el registro sin llamarse como las
  // de arriba quedaría afuera. Alarma para errores honestos, no un límite de seguridad: mira marcas de texto en las pruebas de esa carpeta.
  // Quien la dispare, o suma su nombre a `PRUEBAS_DEL_GUARDIAN` (arquitectura/planificar-mutacion.cjs, si lee el registro) o la explica abajo
  // (no lo lee). La corrida completa de `main` y la nocturna siguen corriendo todos los grupos: un olvido se ve a los minutos.
  const NO_LEEN_EL_REGISTRO: Record<string, string> = {
    "test/arquitectura/desde-el-libro.test.ts":
      "recorre src/ buscando `desdeElLibro`; no lee el registro de decisiones",
    "test/arquitectura/aviso-de-nocturna-roja.test.ts":
      "`execFileSync` corre el script del aviso con un `gh` falso en una carpeta temporal; solo lee su workflow, no el registro",
    "test/arquitectura/lecturas-de-datos.test.ts":
      "cita rutas del registro como ejemplos de lo que es un dato; no abre el registro (la medición de lecturas de datos lo comprueba en cada pull request)",
    "test/arquitectura/catalogo-modulos.test.ts":
      "cita un identificador de decisión en un comentario; solo comprueba que existan carpetas (corrida sola y traza strace: 0 lecturas del registro)",
    "test/arquitectura/accion-con-caso-de-uso.test.ts":
      "cita un identificador de decisión en un comentario (el tope de reservadas); lee `acciones-reservadas.json` y `tope-reservadas.json`, no el registro de decisiones",
    "test/arquitectura/compras-fuente-unica.test.ts":
      "cita un identificador de decisión en un comentario; no abre el registro (corrida sola y traza strace: 0 lecturas)",
    "test/arquitectura/estabilidad-ajenos.test.ts":
      "`git ls-files` solo lista nombres (para ver que cada ajeno exista) y recorre test/integracion; no abre el registro (corrida sola y traza strace: 0 lecturas)",
    "test/arquitectura/tipos-de-venta-cargada-aislados.test.ts":
      "cita un identificador de decisión en un comentario; recorre `src/modulos/fiscal`, `src/modulos/compras` y `src/adaptadores/arca`, no abre el registro",
    "test/arquitectura/tipos-de-factura-t-aislados.test.ts":
      "cita un identificador de decisión en un comentario; recorre `src/modulos/compras` y `src/adaptadores/arca`, no abre el registro",
    "test/arquitectura/lint.test.ts":
      "su `readdirSync(..., { recursive })` recorre las fixtures del lint, no el repo",
    "test/arquitectura/volver-en-todas.test.ts":
      "su `readdirSync(..., { recursive })` recorre las páginas de `apps/web`; no abre el registro",
    "test/arquitectura/reglas.test.ts":
      "su `readdirSync(..., { recursive })` recorre `src/` y `apps/`, no `arquitectura/`",
  };
  const MARCAS_DE_LECTURA_DEL_REPO = [
    /ls-files/,
    /decisiones\/registro/,
    /\bDEC-(?:\d{4}|[A-Z]{2,4}-\d{3})\b/,
    /readdirSync\([^)]*recursive/,
  ];
  const sinDeclarar = (archivos: Record<string, string>) =>
    Object.entries(archivos)
      .filter(([ruta]) => !leeElRegistro(ruta) && !(ruta in NO_LEEN_EL_REGISTRO))
      .filter(([, texto]) => MARCAS_DE_LECTURA_DEL_REPO.some((marca) => marca.test(texto)))
      .map(([ruta]) => ruta);

  it("ninguna prueba de test/arquitectura que recorra el repo queda sin declarar como lectora o como no lectora", () => {
    const archivos = Object.fromEntries(
      globSync("test/arquitectura/*.ts", { cwd: RAIZ }).map((a) => [
        a,
        readFileSync(join(RAIZ, a), "utf8"),
      ]),
    );
    expect(
      sinDeclarar(archivos),
      "recorre el repo: sumá su nombre a PRUEBAS_DEL_GUARDIAN (arquitectura/planificar-mutacion.cjs) si lee el registro, o explicala en NO_LEEN_EL_REGISTRO",
    ).toEqual([]);
  });

  it("violación inyectada: una prueba nueva con `git ls-files` que no está declarada se detecta; una lectora o una explicada, no", () => {
    const ls = 'execFileSync("git", ["ls-files"])';
    expect(sinDeclarar({ "test/arquitectura/escaner-nuevo.test.ts": ls })).toEqual([
      "test/arquitectura/escaner-nuevo.test.ts",
    ]);
    expect(sinDeclarar({ "test/arquitectura/guardian-otro.test.ts": ls })).toEqual([]);
    expect(
      sinDeclarar({ "test/arquitectura/lint.test.ts": "readdirSync(d, { recursive: true })" }),
    ).toEqual([]);
  });

  it("las pruebas explicadas como no lectoras existen (la lista no se pudre)", () => {
    for (const ruta of Object.keys(NO_LEEN_EL_REGISTRO)) {
      expect(existsSync(join(RAIZ, ruta)), ruta).toBe(true);
    }
  });
});
