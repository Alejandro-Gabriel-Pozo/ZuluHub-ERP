import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sumarDias } from "./funciones-con-pantalla-apoyo";
import { aserciones, esRamaDeDigitos, ramasDe } from "./pruebas-sin-azar-apoyo";

/**
 * Regla «pruebas sin azar» (diseño y límites en `pruebas-sin-azar-apoyo.ts`; dueño, 01/12/2026, «Si»). Una prueba no puede afirmar que un texto sacado de `JSON.stringify(...)` NO contiene unos dígitos
 * (`.not.toMatch(/1000|monto/)`, `.not.toContain("77")`): los UUID al azar del mismo JSON los contienen de vez en cuando y la prueba falla sin que nada haya cambiado (#681, 30/11/2026). La forma correcta es mirar las
 * claves del objeto o un valor exacto. Lo existente es deuda con vencimiento (90 días como máximo) y presupuesto por archivo que solo baja (`arquitectura/deuda/pruebas-sin-azar.json`); lo nuevo falla.
 * Previene: una prueba intermitente que hace perder una vuelta de CI (≥ 1 hora de cola) y esconde las fallas reales. Cada caso inyectado de abajo rompe la regla: si se la debilita, esta prueba se pone roja.
 */

const RAIZ = join(import.meta.dirname, "../..");
/** La suma más alta que se aceptó jamás para la deuda (estado inicial del 01/12/2026). Subirla exige cambiar esta línea a propósito, a la vista del PR. */
const TOPE_MAXIMO = 15;
const ES_DE_PRUEBA = /\.(test\.tsx?|recorrido\.ts)$/;

type Presupuesto = Readonly<{ vence: unknown; archivos: unknown }>;

/** La fecha de hoy en Argentina (UTC-3), formato AAAA-MM-DD. */
const hoyEnArgentina = (): string =>
  new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });

/**
 * Todos los problemas de la regla; vacío = cumple. `reales` es la cuenta de aserciones con azar por archivo (solo archivos con al menos una).
 */
function evaluar(entrada: {
  reales: ReadonlyMap<string, number>;
  noAnalizables: readonly string[];
  presupuesto: Presupuesto;
  topeMaximo: number;
  hoy: string;
}): string[] {
  const problemas = entrada.noAnalizables.map((n) => `no analizable: ${n}`);
  const { vence, archivos } = entrada.presupuesto;
  if (typeof vence !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(vence)) {
    problemas.push("pruebas-sin-azar.json: «vence» tiene que ser una fecha AAAA-MM-DD");
  } else if (vence < entrada.hoy) {
    problemas.push(
      `pruebas-sin-azar.json: la deuda venció el ${vence}: corregí las pruebas o renová el plazo a propósito`,
    );
  } else if (vence > sumarDias(entrada.hoy, 90)) {
    problemas.push(
      `pruebas-sin-azar.json: «vence» (${vence}) pasa de 90 días desde hoy (${entrada.hoy})`,
    );
  }
  if (typeof archivos !== "object" || archivos === null || Array.isArray(archivos)) {
    problemas.push("pruebas-sin-azar.json: «archivos» tiene que ser { <archivo>: entero desde 1 }");
    return problemas;
  }
  const presupuesto = new Map<string, number>();
  for (const [archivo, cuenta] of Object.entries(archivos)) {
    if (!Number.isInteger(cuenta) || (cuenta as number) < 1) {
      problemas.push(`pruebas-sin-azar.json: «${archivo}» tiene que ser un entero desde 1`);
    } else presupuesto.set(archivo, cuenta as number);
  }
  for (const [archivo, cuenta] of entrada.reales) {
    const previsto = presupuesto.get(archivo) ?? 0;
    if (cuenta > previsto) {
      problemas.push(
        `${archivo}: ${cuenta} aserción(es) negativa(s) con dígitos sobre un JSON.stringify (hay presupuesto para ${previsto}); mirá las claves del objeto o un valor exacto, no dígitos en un texto con ids al azar`,
      );
    } else if (cuenta < previsto) {
      problemas.push(
        `${archivo} bajó su deuda (${cuenta}): bajá el presupuesto (hoy ${previsto}) en arquitectura/deuda/pruebas-sin-azar.json`,
      );
    }
  }
  for (const archivo of presupuesto.keys()) {
    if (!entrada.reales.has(archivo)) {
      problemas.push(
        `${archivo} ya no tiene deuda: sacalo de arquitectura/deuda/pruebas-sin-azar.json`,
      );
    }
  }
  const suma = [...presupuesto.values()].reduce((a, b) => a + b, 0);
  if (suma > entrada.topeMaximo) {
    problemas.push(
      `pruebas-sin-azar.json: la suma (${suma}) sube por encima de ${entrada.topeMaximo}; solo baja`,
    );
  }
  return problemas;
}

/** Los archivos de prueba bajo una carpeta, sin entrar a `node_modules` ni `.next` (listar todo para descartar después tardaba ~5 s en el CI y rozaba el tope de la prueba). */
function archivosDePrueba(raiz: string, carpeta: string, salida: string[] = []): string[] {
  for (const entrada of readdirSync(join(raiz, carpeta), { withFileTypes: true })) {
    if (entrada.name === "node_modules" || entrada.name === ".next") continue;
    const ruta = `${carpeta}/${entrada.name}`;
    if (entrada.isDirectory()) archivosDePrueba(raiz, ruta, salida);
    else if (ES_DE_PRUEBA.test(entrada.name)) salida.push(ruta);
  }
  return salida;
}

function leerReales(): { reales: Map<string, number>; noAnalizables: string[] } {
  const reales = new Map<string, number>();
  const noAnalizables: string[] = [];
  for (const base of ["src", "apps", "test"]) {
    for (const archivo of archivosDePrueba(RAIZ, base)) {
      try {
        const codigo = readFileSync(join(RAIZ, archivo), "utf8");
        // Solo se parsean los archivos que pueden tener la forma (mirar todo el árbol con TypeScript es lo caro).
        if (!codigo.includes("JSON.stringify") || !codigo.includes(".not.")) continue;
        const encontradas = aserciones(archivo, codigo);
        if (encontradas.length > 0) reales.set(archivo, encontradas.length);
      } catch (error) {
        noAnalizables.push(`${archivo}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
  return { reales, noAnalizables };
}

const PRESUPUESTO_REAL = JSON.parse(
  readFileSync(join(RAIZ, "arquitectura/deuda/pruebas-sin-azar.json"), "utf8"),
) as Presupuesto;

describe("pruebas sin azar: el repositorio real", () => {
  it("ninguna aserción negativa con dígitos sobre un JSON.stringify fuera del presupuesto, que solo baja y vence", () => {
    const { reales, noAnalizables } = leerReales();
    expect(
      evaluar({
        reales,
        noAnalizables,
        presupuesto: PRESUPUESTO_REAL,
        topeMaximo: TOPE_MAXIMO,
        hoy: hoyEnArgentina(),
      }),
    ).toEqual([]);
  }, 60_000);
});

describe("pruebas sin azar: el analizador (cada caso es una violación inyectada o un no-caso)", () => {
  const cuantas = (codigo: string): number => aserciones("x.test.ts", codigo).length;

  it("encuentra una rama de solo dígitos sobre JSON.stringify directo", () => {
    expect(cuantas("expect(JSON.stringify(x)).not.toMatch(/1000|4000|5000|monto/);")).toBe(1);
    expect(cuantas("expect(JSON.stringify(x)).not.toMatch(/monto|5000/);")).toBe(1);
  });

  it("encuentra un número largo como `\\d{11}` y los dígitos sobre una variable que viene de JSON.stringify", () => {
    expect(
      cuantas(
        "const t = JSON.stringify(x);\nexpect(t).not.toMatch(/Cliente |\\d{11}|\\d+\\.\\d{2}/);",
      ),
    ).toBe(1);
    expect(
      cuantas("const t = await JSON.stringify(x);\nexpect(t, 'motivo').not.toMatch(/123456/);"),
    ).toBe(1);
  });

  it("encuentra un texto de solo dígitos en `.not.toContain`", () => {
    expect(cuantas('expect(JSON.stringify(x)).not.toContain("77");')).toBe(1);
    expect(cuantas('expect(JSON.stringify(x), elegida).not.toContain("1000");')).toBe(1);
  });

  it("encuentra la aserción aunque la regex siga en la línea de abajo", () => {
    expect(
      cuantas("expect(JSON.stringify(x)).not.toMatch(\n  /INSCRIPTO|20123456786|Zulu/,\n);"),
    ).toBe(1);
  });

  it("no marca lo que no depende del azar", () => {
    // Palabras, o dígitos con otro carácter que un UUID no tiene.
    expect(cuantas("expect(JSON.stringify(x)).not.toMatch(/monto|password/);")).toBe(0);
    expect(cuantas("expect(JSON.stringify(x)).not.toMatch(/#aa000|#cc0000/);")).toBe(0);
    expect(cuantas("expect(JSON.stringify(x)).not.toMatch(/\\d+\\.\\d{2}/);")).toBe(0);
    expect(cuantas("expect(JSON.stringify(x)).not.toMatch(/\\d+/);")).toBe(0);
    expect(cuantas('expect(JSON.stringify(x)).not.toContain("7");')).toBe(0);
    expect(cuantas('expect(JSON.stringify(x)).not.toContain("monto");')).toBe(0);
    // Una afirmación positiva no puede fallar por coincidencia del azar.
    expect(cuantas('expect(JSON.stringify(x)).toContain("1000");')).toBe(0);
    expect(cuantas("expect(JSON.stringify(x)).toMatch(/1000/);")).toBe(0);
    // Un texto que no viene de JSON.stringify (límite documentado en el apoyo).
    expect(cuantas('expect(texto).not.toContain("77");')).toBe(0);
    expect(cuantas('const t = ["a"].join(",");\nexpect(t).not.toMatch(/1000/);')).toBe(0);
    // La forma correcta: las claves.
    expect(cuantas('expect(Object.keys(despues).sort()).toEqual(["parteId", "sucursalId"]);')).toBe(
      0,
    );
  });

  it("las ramas de una regex se separan sin entrar en grupos ni clases", () => {
    expect(ramasDe("a|b|c")).toEqual(["a", "b", "c"]);
    expect(ramasDe("(?:a|b)|1000")).toEqual(["(?:a|b)", "1000"]);
    expect(ramasDe("[a|b]|12")).toEqual(["[a|b]", "12"]);
    expect(ramasDe("a\\|b")).toEqual(["a\\|b"]);
    expect(esRamaDeDigitos("1000")).toBe(true);
    expect(esRamaDeDigitos("\\d{11}")).toBe(true);
    expect(esRamaDeDigitos("12")).toBe(false);
    expect(esRamaDeDigitos("\\d{2}")).toBe(false);
  });

  it("un archivo con errores de sintaxis se analiza igual (TypeScript es tolerante) y no tira", () => {
    expect(() =>
      aserciones("roto.test.ts", "expect(JSON.stringify(x)).not.toMatch(/1000/"),
    ).not.toThrow();
  });
});

describe("pruebas sin azar: el presupuesto", () => {
  const HOY = "2026-12-01";
  const SANO = {
    reales: new Map([["test/a.test.ts", 2]]),
    noAnalizables: [] as string[],
    presupuesto: { vence: "2027-02-26", archivos: { "test/a.test.ts": 2 } } as Presupuesto,
    topeMaximo: 2,
    hoy: HOY,
  };
  const con = (cambios: Partial<typeof SANO>) => ({ ...SANO, ...cambios });

  it("un mundo sano cumple", () => {
    expect(evaluar(SANO)).toEqual([]);
  });

  it("una aserción nueva en un archivo sin presupuesto falla", () => {
    expect(
      evaluar(
        con({
          reales: new Map([
            ["test/a.test.ts", 2],
            ["test/nuevo.test.ts", 1],
          ]),
        }),
      )[0],
    ).toContain("test/nuevo.test.ts: 1 aserción");
  });

  it("una aserción de más en un archivo con presupuesto falla", () => {
    expect(evaluar(con({ reales: new Map([["test/a.test.ts", 3]]) }))[0]).toContain(
      "test/a.test.ts: 3 aserción",
    );
  });

  it("si la deuda baja, el presupuesto tiene que bajar con ella", () => {
    expect(evaluar(con({ reales: new Map([["test/a.test.ts", 1]]) }))).toEqual([
      "test/a.test.ts bajó su deuda (1): bajá el presupuesto (hoy 2) en arquitectura/deuda/pruebas-sin-azar.json",
    ]);
    expect(evaluar(con({ reales: new Map() }))).toEqual([
      "test/a.test.ts ya no tiene deuda: sacalo de arquitectura/deuda/pruebas-sin-azar.json",
    ]);
  });

  it("la suma no puede pasar del máximo histórico", () => {
    expect(evaluar(con({ topeMaximo: 1 }))).toEqual([
      "pruebas-sin-azar.json: la suma (2) sube por encima de 1; solo baja",
    ]);
  });

  it("el vencimiento: vencido, a más de 90 días o mal escrito falla", () => {
    const con_vence = (vence: unknown) =>
      evaluar(con({ presupuesto: { vence, archivos: { "test/a.test.ts": 2 } } }));
    expect(con_vence("2026-11-30")[0]).toContain("venció");
    expect(con_vence(sumarDias(HOY, 90))).toEqual([]);
    expect(con_vence(sumarDias(HOY, 91))[0]).toContain("pasa de 90 días");
    expect(con_vence("mañana")[0]).toContain("tiene que ser una fecha");
    expect(con_vence(undefined)[0]).toContain("tiene que ser una fecha");
  });

  it("un presupuesto mal formado falla", () => {
    expect(evaluar(con({ presupuesto: { vence: "2027-02-26", archivos: [] } }))[0]).toContain(
      "«archivos» tiene que ser",
    );
    for (const malo of [0, 1.5, "1", null]) {
      expect(
        evaluar(
          con({ presupuesto: { vence: "2027-02-26", archivos: { "test/a.test.ts": malo } } }),
        ).join("\n"),
        String(malo),
      ).toContain("tiene que ser un entero desde 1");
    }
  });

  it("un archivo que no se puede analizar cuenta como problema (fail-closed)", () => {
    expect(evaluar(con({ noAnalizables: ["test/roto.test.ts: error"] }))[0]).toBe(
      "no analizable: test/roto.test.ts: error",
    );
  });
});
