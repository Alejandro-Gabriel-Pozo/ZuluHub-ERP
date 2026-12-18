import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * REGLA (CLAUDE.md «Una regla, un lugar»; «Fechas»: zona de Argentina UTC-3): el desfase de Argentina en milisegundos se define UNA vez, como
 * `DESFASE_DE_ARGENTINA_EN_MS` en `src/primitivas/tiempo/instante-en-argentina.ts`; el día civil y el instante con huso salen de esa primitiva
 * (`diaCivilEnArgentina`, `instanteIsoEnArgentina`) o de `hoyEnArgentina`. Falla si otro archivo de `src` o `apps` (pruebas aparte) escribe el desfase a
 * mano en milisegundos: `3 * 60 * 60 * 1000`, `3 * 3_600_000` o `10_800_000`.
 * Previene: el cálculo del día de Argentina escrito a mano en 7 lugares (medido el 18/12/2026), cada uno libre de desfasarse de los demás (el corte de la caja diaria).
 * También: el nombre de la zona (`"America/Argentina/Buenos_Aires"` entre comillas dobles, como deja el formateador) se escribe solo en `ZONA_DE_ARGENTINA` (`fecha-civil-hasta-hoy.ts`).
 * Qué NO ve: el desfase en otras unidades u horas sueltas (`DESFASE_EN_HORAS = 3`), el literal `T00:00:00-03:00` (que interpreta una fecha con su huso) y la zona escrita dentro de un SQL (`lectura-de-letras-del-emisor.ts`, `repositorio-de-conciliaciones.ts`).
 */

const RAIZ = join(import.meta.dirname, "../..");
const FUENTE = "src/primitivas/tiempo/instante-en-argentina.ts";
const FUENTE_DE_LA_ZONA = "src/primitivas/tiempo/fecha-civil-hasta-hoy.ts";
const ZONA_A_MANO = /"America\/Argentina\/Buenos_Aires"/;
const DESFASE_A_MANO =
  /\b3\s*\*\s*60\s*\*\s*60\s*\*\s*1_?000\b|\b3\s*\*\s*3_?600_?000\b|\b10_?800_?000\b/;

export function desfasesEscritosAMano(archivos: ReadonlyMap<string, string>): string[] {
  return [...archivos]
    .filter(([ruta, texto]) => ruta !== FUENTE && DESFASE_A_MANO.test(texto))
    .map(([ruta]) => ruta)
    .sort();
}

export function zonasEscritasAMano(archivos: ReadonlyMap<string, string>): string[] {
  return [...archivos]
    .filter(([ruta, texto]) => ruta !== FUENTE_DE_LA_ZONA && ZONA_A_MANO.test(texto))
    .map(([ruta]) => ruta)
    .sort();
}

function codigo(): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const carpeta of ["src", "apps"]) {
    for (const r of readdirSync(join(RAIZ, carpeta), { recursive: true, encoding: "utf8" })) {
      if (r.split("/").some((p) => p === "node_modules" || p === ".next")) continue;
      if (!/\.(tsx?|mts|cts)$/.test(r) || r.endsWith(".d.ts") || /\.test\.tsx?$/.test(r)) continue;
      mapa.set(`${carpeta}/${r}`, readFileSync(join(RAIZ, carpeta, r), "utf8"));
    }
  }
  return mapa;
}

describe("desfase de Argentina: una sola definición", () => {
  it("la fuente existe (la regla no pasa en vacío)", () => {
    expect(readFileSync(join(RAIZ, FUENTE), "utf8")).toMatch(
      /export const DESFASE_DE_ARGENTINA_EN_MS = 3 \* 60 \* 60 \* 1000;/,
    );
  });

  it("ningún otro archivo escribe el desfase a mano", () => {
    expect(desfasesEscritosAMano(codigo())).toEqual([]);
  });

  it("ningún otro archivo escribe el nombre de la zona entre comillas dobles (`ZONA_DE_ARGENTINA`)", () => {
    expect(zonasEscritasAMano(codigo())).toEqual([]);
  });

  it.each([
    ["comillas dobles", 'const Z = "America/Argentina/Buenos_Aires";'],
    [
      "en un objeto",
      'new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Buenos_Aires" });',
    ],
  ])("violación inyectada de la zona: %s", (_forma, texto) => {
    expect(zonasEscritasAMano(new Map([["src/x.ts", texto]]))).toEqual(["src/x.ts"]);
  });

  it("la zona escrita dentro de un SQL (sin comillas de TS alrededor) no es de esta regla", () => {
    expect(
      zonasEscritasAMano(
        new Map([["src/x.ts", "sql`at time zone 'America/Argentina/Buenos_Aires' `"]]),
      ),
    ).toEqual([]);
  });

  it.each([
    ["3 * 60 * 60 * 1000", "const D = 3 * 60 * 60 * 1000;"],
    ["3*60*60*1000 sin espacios", "const D = 3*60*60*1000;"],
    ["3 * 3_600_000", "const D = 3 * 3_600_000;"],
    ["10_800_000", "const D = 10_800_000;"],
    ["10800000", "const D = 10800000;"],
  ])("violación inyectada: %s", (_forma, texto) => {
    const archivos = new Map([["src/modulos/x/dominio/dia.ts", texto]]);
    expect(desfasesEscritosAMano(archivos)).toEqual(["src/modulos/x/dominio/dia.ts"]);
  });

  it("no marca otras duraciones ni el uso de la constante", () => {
    const archivos = new Map([
      ["src/a.ts", "const H = 8 * 3_600_000; const D = 24 * 60 * 60 * 1000;"],
      [
        "src/b.ts",
        "import { DESFASE_DE_ARGENTINA_EN_MS } from './p'; t - DESFASE_DE_ARGENTINA_EN_MS;",
      ],
    ]);
    expect(desfasesEscritosAMano(archivos)).toEqual([]);
  });
});
