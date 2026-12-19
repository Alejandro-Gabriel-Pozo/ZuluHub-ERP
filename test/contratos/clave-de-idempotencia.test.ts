import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FORMA_DE_CLAVE } from "../../src/primitivas/libro/clave";

/**
 * Contrato de la forma de la clave de idempotencia (auditoría de invariantes del 18/12/2026, P8; sin refactor ni unificación). La forma `^[A-Za-z0-9_-]{16,128}$` está escrita en
 * el código de cada módulo (la primitiva de libros es su dueña) y en los CHECK de la base. Esta prueba fija que todas dicen lo mismo, y que las que NO lo dicen son una lista cerrada
 * y explicada: ensanchar o achicar una sola copia deja pasar (o rechaza) claves que otra capa trata distinto, y una clave ya guardada deja de ser válida.
 * Previene: una copia que se desfasa sola (código con {16,100} y base con {16,128}), o una columna nueva de clave con otra forma sin que nadie la revise.
 * Qué NO ve: copias con otro alfabeto o con otro nombre que no incluya «CLAVE»; la comparación de huellas está en `huella-de-idempotencia.test.ts`.
 */

const RAIZ = join(import.meta.dirname, "../..");
const FORMA_DE_LA_BASE = "^[A-Za-z0-9_-]{16,128}$";

/** Las copias con OTRO rango, y por qué: solo puede bajar. La clave es el final de la ruta. */
export const DIFERENCIAS_EN_EL_CODIGO: Readonly<Record<string, { rango: string; motivo: string }>> =
  {
    "modulos/compras/casos-de-uso/enviar-pedido-de-pago.ts": {
      rango: "16,90",
      motivo:
        "más estricta que la base (16,128) a propósito: el pedido de pago deriva la clave de otra y necesita margen; todo lo que acepta lo acepta la base",
    },
  };
/** Las columnas de la base con OTRO rango (los libros de stock; ensancharlo o achicarlo rompería claves guardadas). */
export const DIFERENCIAS_EN_LA_BASE: Readonly<Record<string, string>> = {
  "0030_stock.sql": "8,200",
  "0032_lotes_y_recetas.sql": "8,200",
};
const MAXIMO_DE_DIFERENCIAS = 3;

type Copia = { ruta: string; rango: string };

/** Los `/^[A-Za-z0-9_-]{m,n}$/` asignados a un nombre con «CLAVE» (la forma de una clave de idempotencia). */
export function copiasDeLaForma(archivos: ReadonlyMap<string, string>): Copia[] {
  const salida: Copia[] = [];
  for (const [ruta, texto] of archivos) {
    for (const m of texto.matchAll(/\b\w*CLAVE\w*\s*=\s*\/\^\[A-Za-z0-9_-\]\{(\d+),(\d+)\}\$\//g))
      salida.push({ ruta, rango: `${m[1] ?? ""},${m[2] ?? ""}` });
  }
  return salida.sort((a, b) => a.ruta.localeCompare(b.ruta));
}

/** Los rangos de los CHECK de una columna de clave en una migración: `<columna> ~ '^[A-Za-z0-9_-]{m,n}$'`. */
export function rangosDeClaveEnSql(sql: string): string[] {
  return [
    ...sql.matchAll(
      /\b(?:clave|clave_idempotencia|clave_de_confirmacion)\s*~\s*'\^\[A-Za-z0-9_-\]\{(\d+),(\d+)\}\$'/g,
    ),
  ].map((m) => `${m[1] ?? ""},${m[2] ?? ""}`);
}

function leer(carpeta: string, filtro: (r: string) => boolean): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const r of readdirSync(join(RAIZ, carpeta), { recursive: true, encoding: "utf8" })) {
    if (r.split("/").some((p) => p === "node_modules")) continue;
    if (filtro(r)) mapa.set(r, readFileSync(join(RAIZ, carpeta, r), "utf8"));
  }
  return mapa;
}

describe("la forma de la clave de idempotencia: el código", () => {
  const codigo = leer(
    "src",
    (r) => /\.ts$/.test(r) && !r.endsWith(".d.ts") && !/\.test\.ts$/.test(r),
  );
  const copias = copiasDeLaForma(codigo);

  it("la dueña dice lo mismo que la base (la regla no pasa en vacío)", () => {
    expect(FORMA_DE_CLAVE.source).toBe(FORMA_DE_LA_BASE);
    expect(copias.length).toBeGreaterThanOrEqual(9);
  });

  it("toda copia tiene el rango de la base, salvo la lista cerrada de diferencias", () => {
    const distintas = copias
      .filter((c) => c.rango !== "16,128")
      .filter(
        (c) =>
          !Object.entries(DIFERENCIAS_EN_EL_CODIGO).some(
            ([k, v]) => c.ruta.endsWith(k) && c.rango === v.rango,
          ),
      );
    expect(distintas).toEqual([]);
  });

  it("las diferencias son una lista cerrada que existe de verdad y es más estricta que la base", () => {
    expect(Object.keys(DIFERENCIAS_EN_EL_CODIGO).length).toBeLessThanOrEqual(1);
    for (const [k, v] of Object.entries(DIFERENCIAS_EN_EL_CODIGO)) {
      expect(
        copias.some((c) => c.ruta.endsWith(k) && c.rango === v.rango),
        `${k} ya no difiere: sacala`,
      ).toBe(true);
      const [minimo, maximo] = v.rango.split(",").map(Number) as [number, number];
      expect(minimo).toBeGreaterThanOrEqual(16);
      expect(maximo).toBeLessThanOrEqual(128);
    }
  });

  it("violación inyectada: una copia con otro rango, o una copia nueva con otro rango, falla", () => {
    const con = (texto: string) => copiasDeLaForma(new Map([["modulos/x/comun.ts", texto]]));
    expect(con("const FORMA_DE_LA_CLAVE = /^[A-Za-z0-9_-]{16,100}$/;")).toEqual([
      { ruta: "modulos/x/comun.ts", rango: "16,100" },
    ]);
    expect(con("export const FORMA_DE_CLAVE_X = /^[A-Za-z0-9_-]{8,128}$/;")[0]?.rango).toBe(
      "8,128",
    );
    expect(con("const OTRA = /^[A-Za-z0-9_-]{1,64}$/;")).toEqual([]);
  });
});

describe("la forma de la clave de idempotencia: la base", () => {
  const migraciones = leer("migraciones", (r) => /\.sql$/.test(r));

  it("hay CHECK de clave en la base (la regla no pasa en vacío) y la mayoría tiene la forma de la dueña", () => {
    const todos = [...migraciones.values()].flatMap(rangosDeClaveEnSql);
    expect(todos.filter((r) => r === "16,128").length).toBeGreaterThanOrEqual(37);
  });

  it("todo CHECK de clave tiene el rango de la dueña, salvo los libros de stock (lista cerrada)", () => {
    const distintos: string[] = [];
    for (const [ruta, sql] of migraciones)
      for (const rango of rangosDeClaveEnSql(sql))
        if (rango !== "16,128" && DIFERENCIAS_EN_LA_BASE[ruta] !== rango)
          distintos.push(`${ruta}: ${rango}`);
    expect(distintos).toEqual([]);
  });

  it("las diferencias son una lista cerrada que existe de verdad", () => {
    expect(Object.keys(DIFERENCIAS_EN_LA_BASE).length).toBeLessThanOrEqual(MAXIMO_DE_DIFERENCIAS);
    for (const [ruta, rango] of Object.entries(DIFERENCIAS_EN_LA_BASE))
      expect(rangosDeClaveEnSql(migraciones.get(ruta) ?? ""), ruta).toContain(rango);
  });

  it("el rango de los libros de stock en el código es el mismo que el de la base", () => {
    const registro = readFileSync(join(RAIZ, "src/primitivas/libro/registro.ts"), "utf8");
    expect(registro).toContain('formaDeClave: "^[A-Za-z0-9_-]{8,200}$"');
  });

  it("violación inyectada: un CHECK de clave con otro rango se ve", () => {
    expect(rangosDeClaveEnSql("CHECK (clave_idempotencia ~ '^[A-Za-z0-9_-]{16,100}$')")).toEqual([
      "16,100",
    ]);
    expect(rangosDeClaveEnSql("CHECK (codigo ~ '^[A-Za-z0-9_-]{22,64}$')")).toEqual([]);
    expect(rangosDeClaveEnSql("CHECK (clave ~ '^[A-Za-z0-9_-]{16,128}$')")).toEqual(["16,128"]);
  });
});
