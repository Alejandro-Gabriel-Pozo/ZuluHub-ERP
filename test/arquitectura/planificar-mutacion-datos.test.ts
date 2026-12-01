import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * El planificador de la mutación con ARCHIVOS DE DATOS cuyos lectores se midieron (`arquitectura/lecturas-de-datos.json`). Previene: que un PR que solo cambia `funciones.json`, un catálogo congelado
 * o un registro corra los 142 grupos (~760 min) por «no lo explica el grafo» (10 de los 13 PR del 01/12/2026), SIN dejar sin re-mutar lo que ese dato puede cambiar. Cada caso es una violación inyectada:
 * quitar una excepción o el fail-closed rompe uno.
 */
type Grupo = { grupo: string; archivos: string; pruebas?: string; expandidos: string[] };
type Plan = { completo: boolean; motivo: string; grupos: { grupo: string }[] };
const require = createRequire(import.meta.url);
const { planificar, expandir } = require("../../arquitectura/planificar-mutacion.cjs") as {
  planificar: (e: {
    cambios: string[];
    grupos: Grupo[];
    dependencias: Record<string, string[]>;
    lecturasDeDatos: Record<string, string[]>;
    borrados?: string[];
  }) => Plan;
  expandir: (patrones: string, raiz: string) => string[];
};
const { cargarLosGrupos } = require("../../arquitectura/grupos-de-mutacion.cjs") as {
  cargarLosGrupos: (raiz: string) => {
    grupos: { grupo: string; archivos: string; pruebas?: string }[];
  };
};
const RAIZ = join(import.meta.dirname, "../..");

const FUNCIONES = "arquitectura/pantallas/funciones.json";
const LECTORA = "test/arquitectura/funciones-con-pantalla.test.ts";
const OTRA_LECTORA = "test/arquitectura/guardian-evasion.test.ts";
const GUARDIAN = "arquitectura/contratos/guardian.cjs";

// Grafo de juguete: una prueba que lee funciones.json (y ejerce el código de «pantallas»), una prueba del guardián que también lo lee, el guardián y un dominio ajeno.
const DEPENDENCIAS: Record<string, string[]> = {
  "src/pantallas/registro.ts": [],
  "src/ajeno/dominio/ajeno.ts": [],
  "src/ajeno/dominio/ajeno.test.ts": ["src/ajeno/dominio/ajeno.ts"],
  [LECTORA]: ["src/pantallas/registro.ts"],
  [OTRA_LECTORA]: [GUARDIAN],
  "test/arquitectura/guardian-nucleo.test.ts": [GUARDIAN],
  [GUARDIAN]: [],
};
const GRUPOS: Grupo[] = [
  {
    grupo: "pantallas",
    archivos: "src/pantallas/*.ts",
    pruebas: LECTORA,
    expandidos: ["src/pantallas/registro.ts"],
  },
  {
    grupo: "guardián (núcleo)",
    archivos: GUARDIAN,
    pruebas: "test/arquitectura/guardian-nucleo.test.ts",
    expandidos: [GUARDIAN],
  },
  {
    grupo: "guardián (evasiones)",
    archivos: GUARDIAN,
    pruebas: OTRA_LECTORA,
    expandidos: [GUARDIAN],
  },
  {
    grupo: "ajeno",
    archivos: "src/ajeno/dominio/*.ts",
    pruebas: "src/ajeno",
    expandidos: ["src/ajeno/dominio/ajeno.ts"],
  },
];
const nombres = (p: Plan) => p.grupos.map((g) => g.grupo).sort();
const plan = (cambios: string[], lecturasDeDatos: Record<string, string[]>, borrados?: string[]) =>
  planificar({
    cambios,
    grupos: GRUPOS,
    dependencias: DEPENDENCIAS,
    lecturasDeDatos,
    ...(borrados === undefined ? {} : { borrados }),
  });

describe("planificador de mutación con datos de lectores medidos", () => {
  it("un cambio en funciones.json corre el grupo de la prueba que lo lee y NO el guardián ni los ajenos", () => {
    const p = plan([FUNCIONES], { [LECTORA]: [FUNCIONES] });
    expect(p.completo).toBe(false);
    expect(nombres(p)).toEqual(["pantallas"]);
  });

  it("un dato que no figura en el mapa sigue corriendo TODOS los grupos (fail-closed)", () => {
    const p = plan(["arquitectura/pantallas/inventado.json"], { [LECTORA]: [FUNCIONES] });
    expect(p.completo).toBe(true);
    expect(nombres(p)).toEqual(["ajeno", "guardián (evasiones)", "guardián (núcleo)", "pantallas"]);
  });

  it("un dato BORRADO corre todo aunque esté declarado (no hay quien lo lea para verlo)", () => {
    const p = plan([FUNCIONES], { [LECTORA]: [FUNCIONES] }, [FUNCIONES]);
    expect(p.completo).toBe(true);
  });

  it("si una prueba DEL GUARDIÁN lee el dato, corren los grupos del guardián cuyo filtro la incluye, no todos", () => {
    const p = plan([FUNCIONES], { [LECTORA]: [FUNCIONES], [OTRA_LECTORA]: [FUNCIONES] });
    expect(nombres(p)).toEqual(["guardián (evasiones)", "pantallas"]);
  });

  it("un cambio de CÓDIGO del guardián SÍ dispara el guardián (con datos declarados o sin ellos)", () => {
    for (const lecturas of [{}, { [LECTORA]: [FUNCIONES] }]) {
      const p = plan([GUARDIAN], lecturas);
      expect(nombres(p), JSON.stringify(lecturas)).toEqual([
        "guardián (evasiones)",
        "guardián (núcleo)",
      ]);
    }
  });

  it("un dato y código juntos corren la unión: el dato no esconde el código", () => {
    const p = plan([FUNCIONES, "src/ajeno/dominio/ajeno.ts"], { [LECTORA]: [FUNCIONES] });
    expect(nombres(p)).toEqual(["ajeno", "pantallas"]);
  });
});

describe("el dinero sigue corriendo su grupo, con el mapa real de datos", () => {
  it("un cambio en el dominio del dinero dispara su grupo (nivel DINERO_EXACTO), y un dato solo no", () => {
    const real = cargarLosGrupos(RAIZ).grupos.find(
      (g) => g.grupo === "dinero (importe, prorrateo y moneda)",
    );
    expect(real).toBeDefined();
    const expandidos = expandir(real?.archivos ?? "", RAIZ);
    const archivoDeDinero = expandidos.find((a) => !a.endsWith(".test.ts"));
    expect(archivoDeDinero).toBeDefined();
    const prueba = "src/primitivas/dinero/dinero.test.ts";
    const dependencias = { [archivoDeDinero as string]: [], [prueba]: [archivoDeDinero as string] };
    const grupos = [{ ...real, pruebas: real?.pruebas, expandidos } as Grupo];
    const corre = (cambios: string[]) =>
      planificar({ cambios, grupos, dependencias, lecturasDeDatos: { [LECTORA]: [FUNCIONES] } });
    expect(nombres(corre([archivoDeDinero as string]))).toEqual([
      "dinero (importe, prorrateo y moneda)",
    ]);
    expect(nombres(corre([FUNCIONES]))).toEqual([]);
  });
});
