import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Presupuesto de alcance sobre el repositorio REAL (la regla y sus violaciones inyectadas están en `alcance-de-archivos.test.ts`; acá solo se mide el grafo de verdad, ~30 s, por eso va aparte y fuera del filtro de la
 * mutación de `arquitectura/alcance-de-archivos.cjs`). Datos: `arquitectura/deuda/alcance-de-archivos.json`; dueño, 15/12/2026. Previene: que un cambio de una línea encienda decenas de grupos de mutación.
 */

type Modulo = {
  source: string;
  dependencies: {
    resolved: string;
    module: string;
    dependencyTypes: string[];
    couldNotResolve?: boolean;
    coreModule?: boolean;
  }[];
};
type Presupuesto = { vence?: unknown; archivos?: unknown };

const require = createRequire(import.meta.url);
const { dependenciasEnEjecucion } = require("../../arquitectura/aristas-de-tipo.cjs") as {
  dependenciasEnEjecucion: (
    modulos: Modulo[],
    leerTexto: (archivo: string) => string | null,
  ) => Record<string, string[]>;
};
const { contarAlcance, evaluarElAlcance } =
  require("../../arquitectura/alcance-de-archivos.cjs") as {
    contarAlcance: (
      dependencias: Record<string, string[]>,
      esPrueba: (archivo: string) => boolean,
    ) => { total: number; cuantas: Map<string, number> };
    evaluarElAlcance: (entrada: {
      alcance: Map<string, number>;
      total: number;
      existentes: Set<string>;
      presupuesto: Presupuesto;
      hoy: string;
      cantidadMaxima: number;
    }) => string[];
  };
const { leerGrafoCrudo } = require("../../arquitectura/grafo-de-importaciones.cjs") as {
  leerGrafoCrudo: (raiz: string) => Modulo[];
};
const { esPruebaDeNode } = require("../../arquitectura/planificar-mutacion.cjs") as {
  esPruebaDeNode: (archivo: string) => boolean;
};

const RAIZ = join(import.meta.dirname, "../..");
/** La cantidad más alta de archivos declarados que se aceptó jamás (estado inicial del 15/12/2026; subida de 30 a 31 el 18/12/2026 por decisión del dueño, «acepto tus recomendaciones», para declarar `src/puertos/transacciones.ts`, y de 31 a 32 el 19/12/2026, «Sí.», para declarar `src/primitivas/dinero/prorrateo.ts`; y de 32 a 33 el 29/12/2026, «Sí, autorizo subir el tope a 33», para declarar `src/primitivas/texto/nombre-o-razon-social.ts`). Subirla exige cambiar esta línea a propósito, a la vista del PR: la deuda solo baja. */
const CANTIDAD_MAXIMA_DECLARADA = 33;

/** La fecha de hoy en Argentina (UTC-3), formato AAAA-MM-DD. */
const hoyEnArgentina = (): string =>
  new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });

describe("alcance de archivos: el repositorio real", () => {
  it("ningún archivo de src/ pasa el umbral sin estar declarado, y lo declarado ni crece ni vence", () => {
    const modulos = leerGrafoCrudo(RAIZ);
    const leerTexto = (archivo: string): string | null => {
      try {
        return readFileSync(join(RAIZ, archivo), "utf8");
      } catch {
        return null;
      }
    };
    const { total, cuantas } = contarAlcance(
      dependenciasEnEjecucion(modulos, leerTexto),
      esPruebaDeNode,
    );
    const esCodigoDeSrc = (archivo: string) =>
      archivo.startsWith("src/") && !archivo.endsWith(".test.ts");
    const alcance = new Map([...cuantas].filter(([archivo]) => esCodigoDeSrc(archivo)));
    const existentes = new Set(modulos.map((m) => m.source).filter(esCodigoDeSrc));
    const presupuesto = JSON.parse(
      readFileSync(join(RAIZ, "arquitectura/deuda/alcance-de-archivos.json"), "utf8"),
    ) as Presupuesto;
    expect(total).toBeGreaterThan(1000);
    expect(
      evaluarElAlcance({
        alcance,
        total,
        existentes,
        presupuesto,
        hoy: hoyEnArgentina(),
        cantidadMaxima: CANTIDAD_MAXIMA_DECLARADA,
      }),
    ).toEqual([]);
  }, 120_000);
});
