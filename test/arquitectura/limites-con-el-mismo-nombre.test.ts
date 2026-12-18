import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * REGLA (CLAUDE.md «Una regla, un lugar»): un tope con nombre de límite (`LARGO_MAXIMO_…`, `FILAS_MAXIMAS_…`, `LONGITUD_MAXIMA_…`) no se declara en dos archivos de `src` o `apps`
 * (pruebas aparte) ni con otro valor ni como copia privada con el mismo valor: se declara una vez, en su dueña (una primitiva o el módulo del dato), y el resto la importa. Complementa a
 * `fuente-unica.test.ts`, que solo mira las constantes EXPORTADAS (una privada con el mismo nombre y otro valor, como el motivo de 2000 de la consola frente al de 500 del dominio, no la veía).
 * Previene: el mismo límite en dos lugares que se desfasa (medido el 18/12/2026: motivo 2000 contra 500, token 512 ×3, host 253 ×3, filas 20.000 ×3).
 * Qué NO ve: el mismo número con otro nombre, un límite calculado (`2 * 150`) ni nombres fuera de los tres prefijos; lo cubren `fuente-unica.test.ts` y la revisión.
 * Excepciones: nombres genéricos que designan datos DISTINTOS a propósito, con motivo (lista cerrada; solo puede bajar).
 */

const RAIZ = join(import.meta.dirname, "../..");
const NOMBRE_DE_LIMITE = /LARGO_MAXIMO|FILAS_MAXIMAS|LONGITUD_MAXIMA/;

/** Nombre genérico que en cada archivo designa un dato distinto: no es el mismo límite. Lista cerrada: agregar uno exige el motivo y bajarla es gratis. */
export const EXCEPCIONES: Readonly<Record<string, string>> = {
  LARGO_MAXIMO_DE_TEXTO:
    "genérico: es el tope de un texto distinto en cada archivo (saneamiento de ARCA, catálogo de textos, número decimal)",
  LARGO_MAXIMO_DEL_CUERPO:
    "genérico: es el tope del cuerpo de un pedido distinto en cada archivo (segundo factor, ingreso social)",
};
const MAXIMO_DE_EXCEPCIONES = 2;

type Declaracion = { ruta: string; valor: number; exportada: boolean };

export function declaracionesDeLimites(
  archivos: ReadonlyMap<string, string>,
): Map<string, Declaracion[]> {
  const por = new Map<string, Declaracion[]>();
  for (const [ruta, texto] of archivos) {
    const f = ts.createSourceFile(ruta, texto, ts.ScriptTarget.Latest, true);
    for (const s of f.statements) {
      if (!ts.isVariableStatement(s)) continue;
      const exportada = s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) === true;
      for (const d of s.declarationList.declarations) {
        if (
          ts.isIdentifier(d.name) &&
          NOMBRE_DE_LIMITE.test(d.name.text) &&
          d.initializer !== undefined &&
          ts.isNumericLiteral(d.initializer)
        ) {
          const lista = por.get(d.name.text) ?? [];
          lista.push({ ruta, valor: Number(d.initializer.text.replaceAll("_", "")), exportada });
          por.set(d.name.text, lista);
        }
      }
    }
  }
  return por;
}

/** Los nombres de límite declarados en 2+ archivos con otro valor, o con el mismo valor pero alguna copia privada. */
export function limitesRepetidos(
  archivos: ReadonlyMap<string, string>,
  excepciones: Readonly<Record<string, string>> = EXCEPCIONES,
): string[] {
  const salida: string[] = [];
  for (const [nombre, lista] of declaracionesDeLimites(archivos)) {
    if (lista.length < 2 || nombre in excepciones) continue;
    const valores = new Set(lista.map((x) => x.valor));
    if (valores.size > 1 || lista.some((x) => !x.exportada))
      salida.push(`${nombre}: ${lista.map((x) => `${x.ruta}=${String(x.valor)}`).join(", ")}`);
  }
  return salida.sort();
}

function codigo(): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const carpeta of ["src", "apps"]) {
    for (const r of readdirSync(join(RAIZ, carpeta), { recursive: true, encoding: "utf8" })) {
      if (r.split("/").some((p) => p === "node_modules" || p === ".next")) continue;
      if (!/\.tsx?$/.test(r) || r.endsWith(".d.ts") || /\.test\.tsx?$/.test(r)) continue;
      mapa.set(`${carpeta}/${r}`, readFileSync(join(RAIZ, carpeta, r), "utf8"));
    }
  }
  return mapa;
}

describe("límites con el mismo nombre: el código real", () => {
  const archivos = codigo();

  it("la regla ve las fuentes únicas (no pasa en vacío)", () => {
    const vistas = declaracionesDeLimites(archivos);
    expect(vistas.get("LARGO_MAXIMO_DEL_HOST")?.map((d) => d.ruta)).toEqual([
      "src/primitivas/contacto/largo-del-host.ts",
    ]);
    expect(vistas.get("FILAS_MAXIMAS_DE_LA_EXPORTACION")?.length).toBeGreaterThanOrEqual(1);
  });

  it("ningún límite se declara dos veces con otro valor o como copia privada", () => {
    expect(limitesRepetidos(archivos)).toEqual([]);
  }, 60_000);

  it("las excepciones son una lista cerrada que existe de verdad y no crece", () => {
    expect(Object.keys(EXCEPCIONES).length).toBeLessThanOrEqual(MAXIMO_DE_EXCEPCIONES);
    const vistas = declaracionesDeLimites(archivos);
    for (const nombre of Object.keys(EXCEPCIONES)) {
      expect(
        vistas.get(nombre)?.length ?? 0,
        `${nombre} ya no se repite: sacala de EXCEPCIONES`,
      ).toBeGreaterThanOrEqual(2);
    }
  });
});

describe("límites con el mismo nombre: violación inyectada de cada forma", () => {
  const dos = (a: string, b: string) =>
    new Map([
      ["src/a.ts", a],
      ["src/b.ts", b],
    ]);

  it("mismo nombre, otro valor, ambas privadas (el motivo de 2000 contra el de 500)", () => {
    expect(
      limitesRepetidos(
        dos("const LARGO_MAXIMO_DEL_MOTIVO = 2000;", "const LARGO_MAXIMO_DEL_MOTIVO = 500;"),
      ),
    ).toHaveLength(1);
  });

  it("mismo nombre, mismo valor, una copia privada (el token de 512 escrito a mano)", () => {
    expect(
      limitesRepetidos(
        dos("export const LARGO_MAXIMO_DEL_TOKEN = 512;", "const LARGO_MAXIMO_DEL_TOKEN = 512;"),
      ),
    ).toHaveLength(1);
  });

  it("mismo nombre, otro valor, una exportada y una privada", () => {
    expect(
      limitesRepetidos(
        dos("export const FILAS_MAXIMAS_X = 10;", "const FILAS_MAXIMAS_X = 20_000;"),
      ),
    ).toHaveLength(1);
  });

  it("un nombre de la lista de excepciones no cuenta", () => {
    expect(
      limitesRepetidos(
        dos("const LARGO_MAXIMO_DE_TEXTO = 80;", "const LARGO_MAXIMO_DE_TEXTO = 40;"),
      ),
    ).toEqual([]);
  });

  it("no marca una fuente única, dos nombres distintos ni un valor que no es de límite", () => {
    expect(
      limitesRepetidos(dos("export const LARGO_MAXIMO_DEL_HOST = 253;", "const OTRA = 253;")),
    ).toEqual([]);
    expect(
      limitesRepetidos(dos("const LARGO_MAXIMO_A = 10;", "const LARGO_MAXIMO_B = 10;")),
    ).toEqual([]);
    expect(
      limitesRepetidos(dos("export const LARGO_MAXIMO_Z = 5;", "export const LARGO_MAXIMO_Z = 5;")),
    ).toEqual([]);
  });
});
