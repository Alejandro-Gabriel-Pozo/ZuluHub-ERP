import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

/**
 * Selección por símbolo en modo observación (`arquitectura/seleccion-por-simbolo.cjs`; PR2 del arnés de selección, dueño, 15/12/2026). Cada decisión tiene acá el caso que la dispara: si se la quita o se la
 * confunde con otra, falla. Lo más importante: el plan por símbolo es SIEMPRE un subconjunto del actual (nunca suma un grupo) y ante cualquier duda el archivo cuenta entero.
 */

type Simbolo = {
  firma: string;
  cuerpo: string;
  tipo: boolean;
  acotable: boolean;
  refs: Set<string>;
};
type Analisis = { simbolos: Map<string, Simbolo>; resto: string; restoRefs: Set<string> } | null;
type Cambio = { nombre: string; clase: string };
type Comparacion = { tipo: "entero"; razon: string } | { tipo: "simbolos"; cambios: Cambio[] };
type Uso = {
  nombres: Set<string>;
  reexports: { desde: string; hacia: string }[];
  estrella: boolean;
};
type Dep = {
  resolved: string;
  module: string;
  dependencyTypes: string[];
  dynamic?: boolean;
  couldNotResolve?: boolean;
  coreModule?: boolean;
};
type Modulo = { source: string; dependencies: Dep[] };
type Dependencias = Record<string, string[]>;
type Plan = { completo?: boolean; motivo?: string; grupos: { grupo: string }[] };
type Grupo = {
  grupo: string;
  archivos: string;
  pruebas?: string;
  minutos?: number;
  expandidos: string[];
};

const require = createRequire(import.meta.url);
const m = require("../../arquitectura/seleccion-por-simbolo.cjs") as {
  TODO: symbol;
  MODOS: string[];
  analizar: (texto: string, archivo: string) => Analisis;
  compararVersiones: (a: Analisis, b: Analisis) => Comparacion;
  usosDe: (modulo: Modulo, texto: string | null, modo: string) => Map<string, symbol | Uso>;
  propagacion: (
    uso: symbol | Uso | undefined,
    afectado: symbol | Set<string>,
  ) => symbol | Set<string> | null;
  propagar: (e: {
    dependencias: Dependencias;
    afectadosIniciales: Map<string, symbol | Set<string>>;
    usoDe: (importador: string, importado: string) => symbol | Uso | undefined;
  }) => { muertas: Map<string, Set<string>>; afectados: Map<string, symbol | Set<string>> };
  podar: (d: Dependencias, muertas: Map<string, Set<string>>) => Dependencias;
  analizarElCambio: (e: {
    cambios: string[];
    dependencias: Dependencias;
    modulos: Modulo[];
    leerTexto: (a: string) => string | null;
    leerBase: (a: string) => string | null;
  }) => {
    clasificacion: Map<string, Comparacion>;
    resultados: Record<string, { muertas: Map<string, Set<string>>; dependencias: Dependencias }>;
  };
  gruposDeMas: (actual: { grupo: string }[], seleccion: { grupo: string }[]) => string[];
};
const modInforme = require("../../arquitectura/informe-de-seleccion.cjs") as {
  textoDeLaClasificacion: (archivo: string, r: Comparacion) => string;
  informar: (e: {
    plan: Plan;
    entrada: { cambios: string[]; grupos: Grupo[]; dependencias: Dependencias };
    modulos: Modulo[];
    leerTexto: (a: string) => string | null;
    leerBase: (a: string) => string | null;
    h: {
      ahora: () => number;
      planificar: (e: object) => Plan;
      dependenciasDelGrafo: (modulos: Modulo[]) => Dependencias;
    };
  }) => { texto: string; markdown: string; gruposDeMas: Record<string, string[]> };
};
const { dependenciasDelGrafo } = require("../../arquitectura/grafo-de-importaciones.cjs") as {
  dependenciasDelGrafo: (modulos: Modulo[]) => Dependencias;
};
const planificador = require("../../arquitectura/planificar-mutacion.cjs") as {
  planificar: (e: {
    cambios: string[];
    grupos: Grupo[];
    dependencias: Dependencias;
  }) => Plan & { grupos: { grupo: string }[] };
};
const { TODO } = m;

const A = (texto: string, archivo = "src/a.ts") =>
  m.analizar(texto, archivo) as NonNullable<Analisis>;
const nombres = (a: NonNullable<Analisis>) => [...a.simbolos.keys()];

describe("analizar: los exports y su huella", () => {
  it("una función separa firma y cuerpo; el cuerpo cambia sin tocar la firma", () => {
    const base = A("export function f(a: number): number { return a + 1; }");
    const cuerpo = A("export function f(a: number): number { return a + 2; }");
    const firma = A("export function f(a: string): number { return 1; }");
    expect(base.simbolos.get("f")?.firma).toBe(cuerpo.simbolos.get("f")?.firma);
    expect(base.simbolos.get("f")?.cuerpo).not.toBe(cuerpo.simbolos.get("f")?.cuerpo);
    expect(base.simbolos.get("f")?.firma).not.toBe(firma.simbolos.get("f")?.firma);
    expect(base.simbolos.get("f")?.tipo).toBe(false);
  });

  it("la firma incluye parámetros genéricos, parámetros y tipo de retorno", () => {
    const f = (t: string) => A(t).simbolos.get("f")?.firma;
    const base = f("export function f<T>(a: T): T { return a; }");
    expect(f("export function f<U>(a: U): U { return a; }")).not.toBe(base);
    expect(f("export function f<T>(a: T, b: T): T { return a; }")).not.toBe(base);
    expect(f("export function f<T>(a: T): T | null { return a; }")).not.toBe(base);
    expect(f("export function f<T>(a: T): T {\n  return a;\n}")).toBe(base);
  });

  it("los comentarios y el formato no cambian la huella", () => {
    const a = A("export const x = 1;");
    const b = A("/** doc */\nexport  const   x  =  1 ; // nota");
    expect(a.simbolos.get("x")).toEqual(b.simbolos.get("x"));
  });

  it("una constante con función flecha o función anónima separa firma y cuerpo", () => {
    const flecha = A("export const g = (a: number): number => a + 1;");
    const flecha2 = A("export const g = (a: number): number => a + 2;");
    expect(flecha.simbolos.get("g")?.firma).toBe(flecha2.simbolos.get("g")?.firma);
    expect(flecha.simbolos.get("g")?.cuerpo).not.toBe(flecha2.simbolos.get("g")?.cuerpo);
    const anonima = A("export const g = function (a: number): number { return a; };");
    expect(anonima.simbolos.get("g")?.cuerpo).toContain("return a");
    const tipada = A("export const g: Foo = (a: number): number => a + 1;");
    expect(tipada.simbolos.get("g")?.firma).not.toBe(flecha.simbolos.get("g")?.firma);
  });

  it("una constante que no es función es toda firma; cada declaración de una lista es su propio símbolo", () => {
    const a = A("export const x = 1, y = 2;");
    expect(nombres(a)).toEqual(["x", "y"]);
    expect(a.simbolos.get("x")?.cuerpo).toBe("");
    expect(a.simbolos.get("x")?.firma).not.toBe(a.simbolos.get("y")?.firma);
    const b = A("export const x = 1, y = 3;");
    expect(a.simbolos.get("x")).toEqual(b.simbolos.get("x"));
    expect(a.simbolos.get("y")).not.toEqual(b.simbolos.get("y"));
  });

  it("clases, enums, interfaces y tipos son toda firma; solo interfaces y tipos son «tipo»", () => {
    const a = A(
      "export class C {}\nexport enum E { A }\nexport interface I { a: number }\nexport type T = string;",
    );
    expect(nombres(a)).toEqual(["C", "E", "I", "T"]);
    expect([...a.simbolos.values()].map((s) => [s.cuerpo, s.tipo])).toEqual([
      ["", false],
      ["", false],
      ["", true],
      ["", true],
    ]);
  });

  it("export default se llama «default» (función, clase o expresión)", () => {
    expect(nombres(A("export default function () { return 1; }"))).toEqual(["default"]);
    expect(nombres(A("export default function nombre() { return 1; }"))).toEqual(["default"]);
    expect(nombres(A("export default class {}"))).toEqual(["default"]);
    expect(nombres(A("export default class Nombre {}"))).toEqual(["default"]);
    const expresion = A("export default 42;");
    expect(nombres(expresion)).toEqual(["default"]);
    expect(expresion.simbolos.get("default")?.firma).toContain("42");
  });

  it("las sobrecargas de una función se juntan en un solo símbolo", () => {
    const a = A(
      "export function f(a: string): string;\nexport function f(a: number): number;\nexport function f(a: any) { return a; }",
    );
    expect(nombres(a)).toEqual(["f"]);
    const b = A(
      "export function f(a: string): string;\nexport function f(a: boolean): number;\nexport function f(a: any) { return a; }",
    );
    expect(a.simbolos.get("f")?.firma).not.toBe(b.simbolos.get("f")?.firma);
    expect(a.simbolos.get("f")?.tipo).toBe(false);
  });

  it("los re-exports con nombre son símbolos con su origen y si son de solo tipo", () => {
    const a = A('export { x as y, z } from "./o";\nexport type { T } from "./p";');
    expect(nombres(a)).toEqual(["y", "z", "T"]);
    expect(a.simbolos.get("y")?.firma).toBe('reexport "./o" x false');
    expect(a.simbolos.get("z")?.firma).toBe('reexport "./o" z false');
    expect(a.simbolos.get("T")).toEqual({
      firma: 'reexport "./p" T true',
      cuerpo: "",
      tipo: true,
      acotable: true,
      refs: new Set(),
    });
    const inline = A('export { type U } from "./q";');
    expect(inline.simbolos.get("U")?.tipo).toBe(true);
    expect(A('export { x } from "./o";').simbolos.get("x")?.firma).not.toBe(
      A('export { x } from "./otro";').simbolos.get("x")?.firma,
    );
  });

  it("una lista de exports locales es un símbolo por nombre y la declaración queda en el resto", () => {
    const a = A("const interno = 1;\nexport { interno as publico };");
    expect(nombres(a)).toEqual(["publico"]);
    expect(a.simbolos.get("publico")?.firma).toBe("reexport  interno false");
    expect(a.resto).toContain("const interno = 1;");
  });

  it("lo que no es un export va al resto: código interno, imports, `export *` y `export * as`", () => {
    const a = A(
      'import { q } from "./q";\nconst interno = q;\nexport * from "./todos";\nexport * as ns from "./ns";\nexport const x = 1;',
    );
    expect(nombres(a)).toEqual(["x"]);
    expect(a.resto).toBe(
      'import { q } from "./q";\nconst interno = q;\nexport * from "./todos";\nexport * as ns from "./ns";',
    );
  });

  it("lo que no se puede analizar da null: sintaxis rota, `export =`, desestructurar, namespace, `export import`", () => {
    for (const texto of [
      "export const = ;",
      "const a = 1;\nexport = a;",
      "export const { a, b } = obj;",
      "export namespace N { export const a = 1; }",
      "export import a = require('x');",
    ]) {
      expect(m.analizar(texto, "src/a.ts")).toBeNull();
    }
  });

  it("un archivo .tsx se parsea como TSX", () => {
    const a = m.analizar("export const X = () => <div />;", "src/a.tsx");
    expect(a === null ? [] : nombres(a)).toEqual(["X"]);
    expect(m.analizar("export const X = () => <div />;", "src/a.ts")).toBeNull();
  });

  it("los comentarios dentro del cuerpo no cambian la huella; un cambio de formato en la firma sí cuenta como firma", () => {
    const a = A("export function f(a: number) { return a; }");
    const b = A("export function f(a: number) {\n  // nota\n  return a; /* otra */\n}");
    expect(a.simbolos.get("f")?.cuerpo).toBe(b.simbolos.get("f")?.cuerpo);
    const c = A("export function f(a:number) { return a; }");
    expect(c.simbolos.get("f")?.firma).not.toBe(a.simbolos.get("f")?.firma);
    expect(c.simbolos.get("f")?.cuerpo).toBe(a.simbolos.get("f")?.cuerpo);
  });

  it("una constante declarada sin valor es toda firma, y la expresión por defecto no tiene cuerpo ni es tipo", () => {
    const a = A("export declare const x: number;");
    expect(a.simbolos.get("x")).toEqual({
      firma: "x: number",
      cuerpo: "",
      tipo: false,
      acotable: true,
      refs: new Set(["x"]),
    });
    const d = A("export default 42;").simbolos.get("default");
    expect(d?.cuerpo).toBe("");
    expect(d?.tipo).toBe(false);
  });

  it("declaraciones fusionadas: el cuerpo se suma y es «tipo» solo si todas lo son", () => {
    const dos = A("export interface I { a: number }\nexport interface I { b: number }");
    expect(dos.simbolos.get("I")?.tipo).toBe(true);
    const mezcla = A("export interface C { a: number }\nexport class C {}");
    expect(mezcla.simbolos.get("C")?.tipo).toBe(false);
    const sobrecarga = A(
      "export function f(a: string): string;\nexport function f(a: any) { return a; }",
    );
    expect(sobrecarga.simbolos.get("f")?.cuerpo).toBe("\n{\n    return a;\n}");
  });

  it("un archivo vacío no tiene símbolos ni resto", () => {
    const a = A("");
    expect(a.simbolos.size).toBe(0);
    expect(a.resto).toBe("");
  });
});

describe("analizar: qué se puede acotar y de qué depende cada export", () => {
  const acotable = (texto: string, nombre: string) => A(texto).simbolos.get(nombre)?.acotable;

  it("funciones, tipos, re-exports de tipo y valores de solo literales se pueden acotar; clases, enums y valores calculados no", () => {
    for (const texto of [
      "export function f() { g(); }",
      "export const f = () => g();",
      "export const f = function () { return g(); };",
      "export interface f { a: number }",
      "export type f = string;",
      "export const f = 1;",
      "export const f = -1;",
      'export const f = "a";',
      "export const f = `a`;",
      "export const f = true;",
      "export const f = false;",
      "export const f = null;",
      "export const f = (1);",
      "export const f = 1 as const;",
      "export const f = 1 satisfies number;",
      "export const f = [1, 'a', [true]];",
      "export const f = { a: 1, 'b': { c: [2] } };",
      "export declare const f: number;",
      'export type { f } from "./o";',
    ]) {
      expect(acotable(texto, "f"), texto).toBe(true);
    }
    for (const texto of [
      "export class f {}",
      "export enum f { A }",
      "export const f = hacer();",
      "export const f = a + 1;",
      "export const f = [hacer()];",
      "export const f = { a: hacer() };",
      "export const f = { ...otro };",
      "export const f = { g() {} };",
      "export const f = { a };",
      "export const f = `a${b}`;",
      'export { f } from "./o";',
    ]) {
      expect(acotable(texto, "f"), texto).toBe(false);
    }
    expect(acotable("export default 42;", "default")).toBe(true);
    expect(acotable("export default hacer();", "default")).toBe(false);
    expect(acotable("export default class {}", "default")).toBe(false);
    expect(acotable("export default function () {}", "default")).toBe(true);
  });

  it("una declaración fusionada es acotable solo si todas sus partes lo son", () => {
    expect(acotable("export interface C {}\nexport class C {}", "C")).toBe(false);
    expect(acotable("export interface C {}\nexport interface C {}", "C")).toBe(true);
  });

  it("guarda los nombres que cada export usa y los que usa el código interno", () => {
    const a = A(
      "const interno = 1;\nconst otro = interno;\nexport function f() { return g(interno); }\nexport { otro as listado };",
    );
    expect([...(a.simbolos.get("f")?.refs ?? [])]).toEqual(["f", "g", "interno"]);
    expect([...(a.simbolos.get("listado")?.refs ?? [])]).toEqual(["otro", "listado"]);
    expect([...a.restoRefs].sort()).toEqual(["interno", "otro"]);
    expect([...(A('export { x } from "./o";').simbolos.get("x")?.refs ?? [])]).toEqual([]);
  });
});

describe("compararVersiones: qué cambió", () => {
  const comparar = (antes: string, despues: string) => m.compararVersiones(A(antes), A(despues));

  it("sin cambios de huella no hay símbolos cambiados (solo forma)", () => {
    expect(comparar("export const x = 1;", "// c\nexport  const x = 1;")).toEqual({
      tipo: "simbolos",
      cambios: [],
    });
  });

  it("cuerpo, firma, agregado y quitado, cada uno con su clase y en ese orden de nombre", () => {
    const antes =
      "export function a() { return 1; }\nexport function b(x: number) {}\nexport const c = 1;";
    const despues =
      "export function a() { return 2; }\nexport function b(x: string) {}\nexport const d = 1;";
    expect(comparar(antes, despues)).toEqual({
      tipo: "simbolos",
      cambios: [
        { nombre: "a", clase: "cuerpo" },
        { nombre: "b", clase: "firma" },
        { nombre: "c", clase: "quitado" },
        { nombre: "d", clase: "agregado" },
      ],
    });
  });

  it("si cambia la firma y el cuerpo la clase es firma", () => {
    expect(
      comparar(
        "export function a(x: number) { return 1; }",
        "export function a(x: string) { return 2; }",
      ),
    ).toEqual({
      tipo: "simbolos",
      cambios: [{ nombre: "a", clase: "firma" }],
    });
  });

  it("un cambio en el resto (código interno, un import o un `export *`) cuenta el archivo entero", () => {
    const razon = "cambió código que no es un export, un import o un `export *`";
    for (const [antes, despues] of [
      ["const i = 1;\nexport const x = i;", "const i = 2;\nexport const x = i;"],
      [
        'import { a } from "./a";\nexport const x = a;',
        'import { b } from "./a";\nexport const x = b;',
      ],
      ['export * from "./a";', 'export * from "./b";'],
    ] as const) {
      expect(comparar(antes, despues)).toEqual({ tipo: "entero", razon });
    }
  });

  it("un export que usa a otro que cambió también cambió, aunque su texto sea el mismo, y arrastra a los que lo usan", () => {
    const antes =
      "export function a() { return 1; }\nexport function b() { return a(); }\nexport function c() { return b(); }\nexport function libre() { return 0; }";
    const despues = antes.replace("return 1;", "return 2;");
    expect(comparar(antes, despues)).toEqual({
      tipo: "simbolos",
      cambios: [
        { nombre: "a", clase: "cuerpo" },
        { nombre: "b", clase: "dependiente" },
        { nombre: "c", clase: "dependiente" },
      ],
    });
  });

  it("los dependientes se encuentran aunque estén declarados antes que aquello de lo que dependen", () => {
    const antes =
      "export function c() { return b(); }\nexport function b() { return a(); }\nexport function a() { return 1; }";
    const r = comparar(antes, antes.replace("return 1;", "return 2;"));
    expect(r).toEqual({
      tipo: "simbolos",
      cambios: [
        { nombre: "a", clase: "cuerpo" },
        { nombre: "b", clase: "dependiente" },
        { nombre: "c", clase: "dependiente" },
      ],
    });
  });

  it("un cambio en una versión también cuenta lo que usaba la otra (un export quitado)", () => {
    const antes = "export function a() { return 1; }\nexport function b() { return a(); }";
    const despues = "export function b() { return 2; }";
    expect(comparar(antes, despues)).toEqual({
      tipo: "simbolos",
      cambios: [
        { nombre: "a", clase: "quitado" },
        { nombre: "b", clase: "cuerpo" },
      ],
    });
  });

  it("si el código interno usa un export que cambió, el archivo cuenta entero", () => {
    const antes = "export function a() { return 1; }\nconst x = a();\nexport const y = () => x;";
    expect(comparar(antes, antes.replace("return 1", "return 2"))).toEqual({
      tipo: "entero",
      razon: "el código interno usa un export que cambió",
    });
    // …y lo mismo si solo lo usaba la versión nueva.
    const nueva = "export function a() { return 2; }\nconst x = a();\nexport const y = () => x;";
    expect(
      comparar("export function a() { return 1; }\nexport const y = () => 1;", nueva).tipo,
    ).toBe("entero");
  });

  it("si cambia un export que se ejecuta al importarlo, el archivo cuenta entero", () => {
    const razon =
      "cambió un export que se ejecuta al importarlo (clase, enum, valor calculado o re-export de valor)";
    for (const [antes, despues] of [
      ["export class C { a = 1; }", "export class C { a = 2; }"],
      ["export enum E { A = 1 }", "export enum E { A = 2 }"],
      ["export const x = hacer(1);", "export const x = hacer(2);"],
      ["export const x = 1;", "export const x = hacer();"],
      ['export { a } from "./o";', 'export { a } from "./p";'],
      ["export function f() {}", "export function f() {}\nexport class Nueva {}"],
    ] as const) {
      expect(comparar(antes, despues), antes).toEqual({ tipo: "entero", razon });
    }
    expect(comparar("export const x = 1;", "export const x = 2;")).toEqual({
      tipo: "simbolos",
      cambios: [{ nombre: "x", clase: "firma" }],
    });
  });

  it("si alguna de las dos versiones no se puede analizar cuenta entero", () => {
    expect(m.compararVersiones(null, A("export const x = 1;"))).toEqual({
      tipo: "entero",
      razon: "no se puede analizar",
    });
    expect(m.compararVersiones(A("export const x = 1;"), null)).toEqual({
      tipo: "entero",
      razon: "no se puede analizar",
    });
  });

  it("la clasificación se escribe por clase, con los nombres", () => {
    const t = modInforme.textoDeLaClasificacion;
    expect(t("src/a.ts", { tipo: "entero", razon: "motivo" })).toBe(
      "- src/a.ts: archivo entero (motivo)",
    );
    expect(t("src/a.ts", { tipo: "simbolos", cambios: [] })).toBe(
      "- src/a.ts: sin cambios en exports ni en el resto (solo forma)",
    );
    expect(
      t("src/a.ts", {
        tipo: "simbolos",
        cambios: [
          { nombre: "a", clase: "cuerpo" },
          { nombre: "b", clase: "firma" },
          { nombre: "c", clase: "cuerpo" },
        ],
      }),
    ).toBe("- src/a.ts: 3 símbolo(s) (cuerpo: a, c; firma: b)");
  });
});

const dep = (resolved: string, modulo: string, extra: Partial<Dep> = {}): Dep => ({
  resolved,
  module: modulo,
  dependencyTypes: ["local", "import"],
  ...extra,
});
const mod = (source: string, ...dependencies: Dep[]): Modulo => ({ source, dependencies });

describe("usosDe: cómo usa un archivo lo que importa", () => {
  const usos = (texto: string | null, modo: "estricto" | "fino", ...deps: Dep[]) =>
    m.usosDe(mod("src/x.ts", ...deps), texto, modo);
  const uno = (texto: string, modo: "estricto" | "fino", moduloImportado = "./y") =>
    usos(texto, modo, dep("src/y.ts", moduloImportado)).get("src/y.ts");

  it("los nombres importados (el original, no el alias), el default y los de solo tipo según el modo", () => {
    const u = uno('import d, { a as b, c } from "./y";', "estricto") as Uso;
    expect([...u.nombres]).toEqual(["default", "a", "c"]);
    expect(u.estrella).toBe(false);
    expect(u.reexports).toEqual([]);
    expect([...(uno('import type { T } from "./y";', "fino") as Uso).nombres]).toEqual(["T"]);
    expect([...(uno('import { type T, a } from "./y";', "fino") as Uso).nombres]).toEqual([
      "T",
      "a",
    ]);
    expect(uno('import type { T } from "./y";', "estricto")).toBe(TODO);
    expect(uno('import { type T, a } from "./y";', "estricto")).toBe(TODO);
    expect(uno('import type D from "./y";', "estricto")).toBe(TODO);
    expect([...(uno('import type D from "./y";', "fino") as Uso).nombres]).toEqual(["default"]);
  });

  it("solo el default, o `import {}`, se acotan; un import con efecto y un espacio de nombres son todo", () => {
    expect([...(uno('import d from "./y";', "estricto") as Uso).nombres]).toEqual(["default"]);
    expect(uno('import "./y";', "fino")).toBe(TODO);
    expect(uno('import * as ns from "./y";', "fino")).toBe(TODO);
    expect(uno('import d, * as ns from "./y";', "fino")).toBe(TODO);
  });

  it("los re-exports: en el modo estricto son todo; en el fino se resuelven por nombre y `export *`", () => {
    expect(uno('export { a as b } from "./y";', "estricto")).toBe(TODO);
    expect(uno('export * from "./y";', "estricto")).toBe(TODO);
    expect(uno('export * as ns from "./y";', "fino")).toBe(TODO);
    const nombrado = uno('export { a as b, c } from "./y";', "fino") as Uso;
    expect(nombrado.reexports).toEqual([
      { desde: "a", hacia: "b" },
      { desde: "c", hacia: "c" },
    ]);
    expect(nombrado.estrella).toBe(false);
    expect([...nombrado.nombres]).toEqual([]);
    const estrella = uno('export * from "./y";', "fino") as Uso;
    expect(estrella.estrella).toBe(true);
    expect(estrella.reexports).toEqual([]);
  });

  it("varias sentencias al mismo origen se suman; si una no se acota, es todo", () => {
    const u = uno(
      'import { a } from "./y";\nexport { b } from "./y";\nexport * from "./y";',
      "fino",
    ) as Uso;
    expect([...u.nombres]).toEqual(["a"]);
    expect(u.reexports).toEqual([{ desde: "b", hacia: "b" }]);
    expect(u.estrella).toBe(true);
    expect(uno('import { a } from "./y";\nimport * as ns from "./y";', "fino")).toBe(TODO);
    expect(uno('import * as ns from "./y";\nimport { a } from "./y";', "fino")).toBe(TODO);
  });

  it("dos dependencias al mismo archivo con distinto texto de import se suman", () => {
    const u = usos(
      'import { a } from "./y";\nimport { b } from "./y.js";',
      "fino",
      dep("src/y.ts", "./y"),
      dep("src/y.ts", "./y.js"),
    ).get("src/y.ts") as Uso;
    expect([...u.nombres]).toEqual(["a", "b"]);
    const todo = usos(
      'import { a } from "./y";\nimport "./y.js";',
      "fino",
      dep("src/y.ts", "./y"),
      dep("src/y.ts", "./y.js"),
    ).get("src/y.ts");
    expect(todo).toBe(TODO);
    const alReves = usos(
      'import "./y";\nimport { a } from "./y.js";',
      "fino",
      dep("src/y.ts", "./y"),
      dep("src/y.ts", "./y.js"),
    ).get("src/y.ts");
    expect(alReves).toBe(TODO);
  });

  it("una dependencia dinámica, sin sentencia que la explique, o con el archivo ilegible, es todo", () => {
    expect(
      usos('import { a } from "./y";', "fino", dep("src/y.ts", "./y", { dynamic: true })).get(
        "src/y.ts",
      ),
    ).toBe(TODO);
    expect(usos("const a = 1;", "fino", dep("src/y.ts", "./y")).get("src/y.ts")).toBe(TODO);
    expect(usos(null, "fino", dep("src/y.ts", "./y")).get("src/y.ts")).toBe(TODO);
    expect(usos("export const = ;", "fino", dep("src/y.ts", "./y")).get("src/y.ts")).toBe(TODO);
    expect(
      usos('import { a } from "./y";', "fino", dep("src/y.ts", "./y", { dynamic: false })).get(
        "src/y.ts",
      ),
    ).not.toBe(TODO);
  });

  it("solo cuentan las sentencias del módulo que se pregunta, no las de otros ni los export locales", () => {
    const u = usos(
      'import { a } from "./y";\nimport { zzz } from "./z";\nexport { q };\nconst q = 1;\nexport { w } from "./otro";',
      "fino",
      dep("src/y.ts", "./y"),
    );
    const uso = u.get("src/y.ts") as Uso;
    expect([...uso.nombres]).toEqual(["a"]);
    expect(uso.reexports).toEqual([]);
  });

  it("lo que no se pudo resolver y los módulos del núcleo no figuran", () => {
    const u = usos(
      'import { a } from "./y";\nimport fs from "node:fs";\nimport z from "./z";',
      "fino",
      dep("src/y.ts", "./y"),
      dep("node:fs", "node:fs", { coreModule: true }),
      dep("src/z.ts", "./z", { couldNotResolve: true }),
    );
    expect([...u.keys()]).toEqual(["src/y.ts"]);
  });

  it("un export que no es de otro módulo no cuenta como uso", () => {
    const u = usos('export const a = 1;\nimport { b } from "./y";', "fino", dep("src/y.ts", "./y"));
    expect([...(u.get("src/y.ts") as Uso).nombres]).toEqual(["b"]);
  });
});

describe("propagacion: qué pasa por una arista", () => {
  const uso = (parcial: Partial<Uso> = {}): Uso => ({
    nombres: new Set(),
    reexports: [],
    estrella: false,
    ...parcial,
  });

  it("sin uso conocido o con el importado entero afectado, el importador queda entero", () => {
    expect(m.propagacion(undefined, new Set(["a"]))).toBe(TODO);
    expect(m.propagacion(TODO, new Set(["a"]))).toBe(TODO);
    expect(m.propagacion(uso(), TODO)).toBe(TODO);
  });

  it("importar un símbolo cambiado deja al importador entero; importar otro, no", () => {
    expect(m.propagacion(uso({ nombres: new Set(["a", "b"]) }), new Set(["b"]))).toBe(TODO);
    expect(m.propagacion(uso({ nombres: new Set(["a"]) }), new Set(["b"]))).toBeNull();
    expect(m.propagacion(uso(), new Set(["b"]))).toBeNull();
  });

  it("un re-export con nombre pasa el nombre nuevo, solo del que cambió", () => {
    const u = uso({
      reexports: [
        { desde: "a", hacia: "x" },
        { desde: "b", hacia: "y" },
      ],
    });
    expect(m.propagacion(u, new Set(["a"]))).toEqual(new Set(["x"]));
    expect(m.propagacion(u, new Set(["a", "b"]))).toEqual(new Set(["x", "y"]));
    expect(m.propagacion(u, new Set(["z"]))).toBeNull();
  });

  it("`export *` pasa todos los nombres menos «default»", () => {
    expect(m.propagacion(uso({ estrella: true }), new Set(["a", "default", "b"]))).toEqual(
      new Set(["a", "b"]),
    );
    expect(m.propagacion(uso({ estrella: true }), new Set(["default"]))).toBeNull();
    expect(m.propagacion(uso({ estrella: true }), new Set())).toBeNull();
  });
});

describe("propagar: el grafo y las aristas muertas", () => {
  /** Un uso por arista «importador→importado» a partir de una tabla. */
  const tabla =
    (usos: Record<string, symbol | Partial<Uso>>) => (importador: string, importado: string) => {
      const valor = usos[`${importador}->${importado}`];
      if (valor === undefined || typeof valor === "symbol") return valor;
      return { nombres: new Set<string>(), reexports: [], estrella: false, ...valor };
    };
  const nombresDe = (...n: string[]) => ({ nombres: new Set(n) });
  const D: Dependencias = {
    "c.ts": [],
    "usa.ts": ["c.ts"],
    "noUsa.ts": ["c.ts"],
    "t1.test.ts": ["usa.ts"],
    "t2.test.ts": ["noUsa.ts"],
  };

  it("el que usa lo cambiado queda entero y propaga hacia arriba; el que no, no, y su arista queda muerta", () => {
    const r = m.propagar({
      dependencias: D,
      afectadosIniciales: new Map([["c.ts", new Set(["a"])]]),
      usoDe: tabla({
        "usa.ts->c.ts": nombresDe("a"),
        "noUsa.ts->c.ts": nombresDe("otro"),
        "t1.test.ts->usa.ts": nombresDe("lo-que-sea"),
        "t2.test.ts->noUsa.ts": nombresDe("x"),
      }),
    });
    expect([...r.afectados.keys()].sort()).toEqual(["c.ts", "t1.test.ts", "usa.ts"]);
    expect(r.afectados.get("usa.ts")).toBe(TODO);
    expect([...r.muertas]).toEqual([["noUsa.ts", new Set(["c.ts"])]]);
  });

  it("las aristas hacia un importado entero afectado nunca son muertas", () => {
    const r = m.propagar({
      dependencias: D,
      afectadosIniciales: new Map([["c.ts", TODO]]),
      usoDe: tabla({}),
    });
    expect(r.muertas.size).toBe(0);
    expect([...r.afectados.keys()].sort()).toEqual([
      "c.ts",
      "noUsa.ts",
      "t1.test.ts",
      "t2.test.ts",
      "usa.ts",
    ]);
  });

  it("un re-export lleva el nombre hacia arriba y corta a quienes no usan ese nombre", () => {
    const dependencias: Dependencias = {
      "c.ts": [],
      "barril.ts": ["c.ts"],
      "usa.ts": ["barril.ts"],
      "noUsa.ts": ["barril.ts"],
    };
    const r = m.propagar({
      dependencias,
      afectadosIniciales: new Map([["c.ts", new Set(["a"])]]),
      usoDe: tabla({
        "barril.ts->c.ts": { reexports: [{ desde: "a", hacia: "b" }] },
        "usa.ts->barril.ts": nombresDe("b"),
        "noUsa.ts->barril.ts": nombresDe("a"),
      }),
    });
    expect(r.afectados.get("barril.ts")).toEqual(new Set(["b"]));
    expect(r.afectados.get("usa.ts")).toBe(TODO);
    expect(r.afectados.has("noUsa.ts")).toBe(false);
    expect([...r.muertas]).toEqual([["noUsa.ts", new Set(["barril.ts"])]]);
  });

  it("dos orígenes que pasan nombres distintos al mismo barril se suman; el que no agrega nada no lo reprocesa", () => {
    const dependencias: Dependencias = {
      "c1.ts": [],
      "c2.ts": [],
      "barril.ts": ["c1.ts", "c2.ts"],
      "u.ts": ["barril.ts"],
    };
    const r = m.propagar({
      dependencias,
      afectadosIniciales: new Map([
        ["c1.ts", new Set(["a"])],
        ["c2.ts", new Set(["a2"])],
      ]),
      usoDe: tabla({
        "barril.ts->c1.ts": { reexports: [{ desde: "a", hacia: "x" }] },
        "barril.ts->c2.ts": { reexports: [{ desde: "a2", hacia: "x" }] },
        "u.ts->barril.ts": nombresDe("y"),
      }),
    });
    expect(r.afectados.get("barril.ts")).toEqual(new Set(["x"]));
    expect(r.muertas.get("u.ts")).toEqual(new Set(["barril.ts"]));
  });

  it("un barril que primero recibe un nombre y después otro los junta, y uno que ya es entero no vuelve atrás", () => {
    const dependencias: Dependencias = {
      "c1.ts": [],
      "c2.ts": [],
      "barril.ts": ["c1.ts", "c2.ts"],
      "u.ts": ["barril.ts"],
    };
    const r = m.propagar({
      dependencias,
      afectadosIniciales: new Map([
        ["c1.ts", new Set(["a"])],
        ["c2.ts", new Set(["b"])],
      ]),
      usoDe: tabla({
        "barril.ts->c1.ts": { reexports: [{ desde: "a", hacia: "x" }] },
        "barril.ts->c2.ts": { reexports: [{ desde: "b", hacia: "z" }] },
        "u.ts->barril.ts": nombresDe("z"),
      }),
    });
    expect(r.afectados.get("barril.ts")).toEqual(new Set(["x", "z"]));
    expect(r.afectados.get("u.ts")).toBe(TODO);
    const entero = m.propagar({
      dependencias,
      afectadosIniciales: new Map<string, symbol | Set<string>>([
        ["c1.ts", TODO],
        ["c2.ts", new Set(["b"])],
      ]),
      usoDe: tabla({ "barril.ts->c2.ts": { reexports: [{ desde: "b", hacia: "z" }] } }),
    });
    expect(entero.afectados.get("barril.ts")).toBe(TODO);
  });

  it("un cambio sin símbolos (conjunto vacío) deja todas sus aristas muertas", () => {
    const r = m.propagar({
      dependencias: D,
      afectadosIniciales: new Map([["c.ts", new Set<string>()]]),
      usoDe: tabla({ "usa.ts->c.ts": nombresDe("a"), "noUsa.ts->c.ts": nombresDe("b") }),
    });
    expect([...r.afectados.keys()]).toEqual(["c.ts"]);
    expect([...r.muertas.keys()].sort()).toEqual(["noUsa.ts", "usa.ts"]);
  });

  it("un ciclo de re-exports que vuelve a pasar el mismo nombre termina", () => {
    const r = m.propagar({
      dependencias: { "a.ts": ["b.ts"], "b.ts": ["a.ts"] },
      afectadosIniciales: new Map([["a.ts", new Set(["x"])]]),
      usoDe: tabla({
        "b.ts->a.ts": { reexports: [{ desde: "x", hacia: "x" }] },
        "a.ts->b.ts": { reexports: [{ desde: "x", hacia: "x" }] },
      }),
    });
    expect(r.afectados.get("b.ts")).toEqual(new Set(["x"]));
    expect(r.afectados.get("a.ts")).toEqual(new Set(["x"]));
  });

  it("un importador con dos aristas muertas las lista a las dos", () => {
    const r = m.propagar({
      dependencias: { "c1.ts": [], "c2.ts": [], "x.ts": ["c1.ts", "c2.ts"] },
      afectadosIniciales: new Map([
        ["c1.ts", new Set(["a"])],
        ["c2.ts", new Set(["b"])],
      ]),
      usoDe: tabla({ "x.ts->c1.ts": nombresDe("otro"), "x.ts->c2.ts": nombresDe("otro") }),
    });
    expect(r.muertas.get("x.ts")).toEqual(new Set(["c1.ts", "c2.ts"]));
  });

  it("un ciclo termina", () => {
    const r = m.propagar({
      dependencias: { "a.ts": ["b.ts"], "b.ts": ["a.ts"] },
      afectadosIniciales: new Map([["a.ts", new Set(["x"])]]),
      usoDe: tabla({ "b.ts->a.ts": nombresDe("x"), "a.ts->b.ts": nombresDe("y") }),
    });
    expect(r.afectados.get("b.ts")).toBe(TODO);
    expect(r.afectados.get("a.ts")).toBe(TODO);
  });

  it("podar saca solo las aristas muertas y deja los archivos", () => {
    const podado = m.podar(
      { "a.ts": ["b.ts", "c.ts"], "b.ts": [], "d.ts": ["b.ts"] },
      new Map([["a.ts", new Set(["b.ts"])]]),
    );
    expect(podado).toEqual({ "a.ts": ["c.ts"], "b.ts": [], "d.ts": ["b.ts"] });
  });
});

/** Un repositorio de juguete: texto base y texto nuevo por archivo, con el grafo y los módulos que saldrían de la herramienta de importaciones. */
const BASE: Record<string, string> = {
  "src/c.ts": "export function usado() { return 1; }\nexport function libre() { return 2; }\n",
  "src/barril.ts": 'export { usado as usadoPorBarril, libre } from "./c";\n',
  "src/estrella.ts": 'export * from "./c";\n',
  "src/usa.ts": 'import { usado } from "./c";\nexport const u = usado();\n',
  "src/noUsa.ts": 'import { libre } from "./c";\nexport const n = libre();\n',
  "src/porBarril.ts":
    'import { usadoPorBarril } from "./barril";\nexport const b = usadoPorBarril();\n',
  "src/soloLibre.ts": 'import { libre } from "./barril";\nexport const l = libre();\n',
  "src/usa.test.ts": 'import { u } from "./usa";\nexport const t1 = u;\n',
  "src/noUsa.test.ts": 'import { n } from "./noUsa";\nexport const t2 = n;\n',
  "src/porBarril.test.ts": 'import { b } from "./porBarril";\nexport const t3 = b;\n',
  "src/soloLibre.test.ts": 'import { l } from "./soloLibre";\nexport const t4 = l;\n',
};
const IMPORTA: [string, string, string][] = [
  ["src/barril.ts", "src/c.ts", "./c"],
  ["src/estrella.ts", "src/c.ts", "./c"],
  ["src/usa.ts", "src/c.ts", "./c"],
  ["src/noUsa.ts", "src/c.ts", "./c"],
  ["src/porBarril.ts", "src/barril.ts", "./barril"],
  ["src/soloLibre.ts", "src/barril.ts", "./barril"],
  ["src/usa.test.ts", "src/usa.ts", "./usa"],
  ["src/noUsa.test.ts", "src/noUsa.ts", "./noUsa"],
  ["src/porBarril.test.ts", "src/porBarril.ts", "./porBarril"],
  ["src/soloLibre.test.ts", "src/soloLibre.ts", "./soloLibre"],
];
const DEPS_JUGUETE: Dependencias = Object.fromEntries(
  Object.keys(BASE).map((a) => [a, IMPORTA.filter(([de]) => de === a).map(([, a2]) => a2)]),
);
const MODULOS_JUGUETE: Modulo[] = Object.keys(BASE).map((a) =>
  mod(a, ...IMPORTA.filter(([de]) => de === a).map(([, destino, texto]) => dep(destino, texto))),
);
const GRUPOS_JUGUETE: Grupo[] = ["usa", "noUsa", "porBarril", "soloLibre", "c"].map(
  (nombre, i) => ({
    grupo: nombre,
    archivos: `src/${nombre}.ts`,
    pruebas: `src/${nombre}.test.ts`,
    minutos: i + 1,
    expandidos: [`src/${nombre}.ts`],
  }),
);
const gruposDeJuguete = GRUPOS_JUGUETE.filter((g) => g.grupo !== "c").concat([
  {
    grupo: "c",
    archivos: "src/c.ts",
    pruebas: "src/usa.test.ts",
    minutos: 9,
    expandidos: ["src/c.ts"],
  },
]);

function cambiar(cambios: Record<string, string>) {
  const entrada = {
    cambios: Object.keys(cambios),
    grupos: gruposDeJuguete,
    dependencias: DEPS_JUGUETE,
  };
  return {
    entrada,
    leerTexto: (a: string) => cambios[a] ?? BASE[a] ?? null,
    leerBase: (a: string) => BASE[a] ?? null,
  };
}
const gruposDe = (dependencias: Dependencias, cambios: string[]) =>
  planificador
    .planificar({ cambios, grupos: gruposDeJuguete, dependencias })
    .grupos.map((g) => g.grupo)
    .sort();

describe("analizarElCambio y el plan por símbolo, sobre un repositorio de juguete", () => {
  const CUERPO_USADO = BASE["src/c.ts"]?.replace("return 1", "return 11") ?? "";
  const CUERPO_LIBRE = BASE["src/c.ts"]?.replace("return 2", "return 22") ?? "";

  it("un cambio en el cuerpo de un símbolo solo alcanza a quienes lo usan; el modo estricto no mira los re-exports", () => {
    const { entrada, leerTexto, leerBase } = cambiar({ "src/c.ts": CUERPO_USADO });
    const r = m.analizarElCambio({ ...entrada, modulos: MODULOS_JUGUETE, leerTexto, leerBase });
    expect(r.clasificacion.get("src/c.ts")).toEqual({
      tipo: "simbolos",
      cambios: [{ nombre: "usado", clase: "cuerpo" }],
    });
    // Actual: todos los que importan c.ts, directa o indirectamente.
    const actual = gruposDe(DEPS_JUGUETE, ["src/c.ts"]);
    expect(actual).toEqual(["c", "noUsa", "porBarril", "soloLibre", "usa"]);
    // Estricto: `noUsa` importa `libre` (no cambió): muerta; los re-exports del barril y `export *` cuentan todo.
    expect(gruposDe(r.resultados["estricto"]?.dependencias ?? {}, ["src/c.ts"])).toEqual([
      "c",
      "porBarril",
      "soloLibre",
      "usa",
    ]);
    // Fino: el barril pasa solo `usadoPorBarril`; `soloLibre` importa `libre` del barril: muerta.
    expect(gruposDe(r.resultados["fino"]?.dependencias ?? {}, ["src/c.ts"])).toEqual([
      "c",
      "porBarril",
      "usa",
    ]);
  });

  it("cambiar otro símbolo corta a otros importadores", () => {
    const { entrada, leerTexto, leerBase } = cambiar({ "src/c.ts": CUERPO_LIBRE });
    const r = m.analizarElCambio({ ...entrada, modulos: MODULOS_JUGUETE, leerTexto, leerBase });
    expect(gruposDe(r.resultados["fino"]?.dependencias ?? {}, ["src/c.ts"])).toEqual([
      "c",
      "noUsa",
      "soloLibre",
    ]);
  });

  it("quien importa un export que usa al que cambió también queda afectado", () => {
    const base =
      "export function fuente() { return 1; }\nexport function envoltorio() { return fuente(); }\n";
    const nuevos: Record<string, string> = { "src/c.ts": base.replace("return 1", "return 2") };
    const baseTexto: Record<string, string> = {
      ...BASE,
      "src/c.ts": base,
      "src/usa.ts": 'import { envoltorio } from "./c";\nexport const u = envoltorio();\n',
    };
    const r = m.analizarElCambio({
      cambios: ["src/c.ts"],
      dependencias: DEPS_JUGUETE,
      modulos: MODULOS_JUGUETE,
      leerTexto: (a) => nuevos[a] ?? baseTexto[a] ?? null,
      leerBase: (a) => baseTexto[a] ?? null,
    });
    expect(r.clasificacion.get("src/c.ts")).toEqual({
      tipo: "simbolos",
      cambios: [
        { nombre: "fuente", clase: "cuerpo" },
        { nombre: "envoltorio", clase: "dependiente" },
      ],
    });
    expect(r.resultados["fino"]?.dependencias["src/usa.ts"]).toEqual(["src/c.ts"]);
  });

  it("un cambio que no es de un export cuenta el archivo entero: el plan es el actual", () => {
    const { entrada, leerTexto, leerBase } = cambiar({
      "src/c.ts": `${BASE["src/c.ts"]}const interno = 1;\n`,
    });
    const r = m.analizarElCambio({ ...entrada, modulos: MODULOS_JUGUETE, leerTexto, leerBase });
    expect(r.clasificacion.get("src/c.ts")?.tipo).toBe("entero");
    for (const modo of m.MODOS) {
      expect(r.resultados[modo]?.muertas.size).toBe(0);
      expect(r.resultados[modo]?.dependencias).toEqual(DEPS_JUGUETE);
    }
  });

  it("un cambio solo de forma deja todas las aristas muertas", () => {
    const { entrada, leerTexto, leerBase } = cambiar({
      "src/c.ts": `// nota\n${BASE["src/c.ts"]}`,
    });
    const r = m.analizarElCambio({ ...entrada, modulos: MODULOS_JUGUETE, leerTexto, leerBase });
    expect(r.clasificacion.get("src/c.ts")).toEqual({ tipo: "simbolos", cambios: [] });
    expect(gruposDe(r.resultados["fino"]?.dependencias ?? {}, ["src/c.ts"])).toEqual(["c"]);
  });

  it("un nombre que solo termina en .ts no cuenta como archivo de TypeScript", () => {
    const r = m.analizarElCambio({
      cambios: ["src/datos.ts.json", "src/a.tsx.bak"],
      dependencias: { "src/datos.ts.json": [], "src/a.tsx.bak": [] },
      modulos: [],
      leerTexto: () => "export const x = 1;",
      leerBase: () => "export const x = 2;",
    });
    expect(r.clasificacion.size).toBe(0);
  });

  it("un archivo nuevo o borrado, o que no es .ts, o que no está en el grafo, no se acota", () => {
    const base = (a: string) => (a === "src/nuevo.ts" ? null : (BASE[a] ?? null));
    const r = m.analizarElCambio({
      cambios: ["src/nuevo.ts", "src/c.ts", "README.md", "src/fuera.ts", "src/c.cjs"],
      dependencias: { ...DEPS_JUGUETE, "src/nuevo.ts": [], "src/c.cjs": [] },
      modulos: MODULOS_JUGUETE,
      leerTexto: (a) => (a === "src/c.ts" ? null : (BASE[a] ?? "export const x = 1;")),
      leerBase: base,
    });
    expect([...r.clasificacion]).toEqual([
      ["src/nuevo.ts", { tipo: "entero", razon: "archivo nuevo o borrado" }],
      ["src/c.ts", { tipo: "entero", razon: "archivo nuevo o borrado" }],
    ]);
  });

  it("una arista que la herramienta de importaciones no conoce (un enlace del guardián) cuenta todo", () => {
    const { entrada, leerTexto, leerBase } = cambiar({ "src/c.ts": CUERPO_LIBRE });
    const sinModulos = MODULOS_JUGUETE.filter((x) => x.source !== "src/noUsa.ts");
    const r = m.analizarElCambio({ ...entrada, modulos: sinModulos, leerTexto, leerBase });
    expect(gruposDe(r.resultados["fino"]?.dependencias ?? {}, ["src/c.ts"])).toContain("noUsa");
  });

  it("un archivo que se importa sin que el texto del importador lo explique cuenta todo", () => {
    const { entrada, leerBase } = cambiar({ "src/c.ts": CUERPO_LIBRE });
    const r = m.analizarElCambio({
      ...entrada,
      modulos: MODULOS_JUGUETE,
      leerTexto: (a) =>
        a === "src/noUsa.ts"
          ? null
          : entrada.cambios.includes(a)
            ? CUERPO_LIBRE
            : (BASE[a] ?? null),
      leerBase,
    });
    expect(gruposDe(r.resultados["fino"]?.dependencias ?? {}, ["src/c.ts"])).toContain("noUsa");
  });
});

describe("el plan por símbolo es siempre un subconjunto del actual", () => {
  const VARIANTES: Record<string, string>[] = [
    { "src/c.ts": BASE["src/c.ts"]?.replace("return 1", "return 11") ?? "" },
    { "src/c.ts": BASE["src/c.ts"]?.replace("usado()", "usado(x: number)") ?? "" },
    { "src/c.ts": `${BASE["src/c.ts"]}export const nuevo = 1;\n` },
    { "src/c.ts": BASE["src/c.ts"]?.replace("export function libre() { return 2; }\n", "") ?? "" },
    { "src/c.ts": `${BASE["src/c.ts"]}const interno = 1;\n` },
    { "src/barril.ts": 'export { libre } from "./c";\n' },
    { "src/estrella.ts": 'export * from "./c";\nexport const mas = 1;\n' },
    { "src/usa.ts": 'import { usado } from "./c";\nexport const u = usado() + 1;\n' },
    {
      "src/c.ts": BASE["src/c.ts"]?.replace("return 1", "return 11") ?? "",
      "src/usa.ts": "export const u = 1;\n",
    },
    { "src/c.ts": "export const roto = ;" },
  ];

  it.each(VARIANTES.map((v, i) => [i, v] as const))("variante %i", (_i, cambios) => {
    const { entrada, leerTexto, leerBase } = cambiar(cambios);
    const r = m.analizarElCambio({ ...entrada, modulos: MODULOS_JUGUETE, leerTexto, leerBase });
    const actual = planificador.planificar(entrada).grupos;
    for (const modo of m.MODOS) {
      const seleccion = planificador.planificar({
        ...entrada,
        dependencias: r.resultados[modo]?.dependencias ?? {},
      }).grupos;
      expect(m.gruposDeMas(actual, seleccion)).toEqual([]);
    }
  });

  it("gruposDeMas lista los grupos que el actual no tiene", () => {
    expect(
      m.gruposDeMas(
        [{ grupo: "a" }, { grupo: "b" }],
        [{ grupo: "b" }, { grupo: "z" }, { grupo: "y" }],
      ),
    ).toEqual(["z", "y"]);
    expect(m.gruposDeMas([{ grupo: "a" }], [])).toEqual([]);
  });
});

describe("informar: el informe de la comparación", () => {
  const ahoraDeA = (...instantes: number[]) => {
    let i = 0;
    return () => instantes[i++] ?? 0;
  };
  const CUERPO = BASE["src/c.ts"]?.replace("return 1", "return 11") ?? "";

  function informe(
    extra: Partial<Parameters<typeof modInforme.informar>[0]> = {},
    cambios = { "src/c.ts": CUERPO },
  ) {
    const { entrada, leerTexto, leerBase } = cambiar(cambios);
    return modInforme.informar({
      plan: planificador.planificar(entrada),
      entrada,
      modulos: MODULOS_JUGUETE,
      leerTexto,
      leerBase,
      h: {
        dependenciasDelGrafo,
        ahora: ahoraDeA(1000, 1250),
        planificar: (e) => planificador.planificar(e as never),
      },
      ...extra,
    });
  }

  it("compara el plan actual con cada modo, en minutos, y dice qué no correría el modo fino", () => {
    const r = informe();
    expect(r.texto).toBe(
      [
        "Selección por símbolo (observación; NO cambia qué corre):",
        "- src/c.ts: 1 símbolo(s) (cuerpo: usado)",
        "- plan actual: 5 grupo(s), 19 min declarados",
        "- por símbolo (estricto): 4 grupo(s), 17 min declarados (ahorra 2 min; 1 importador(es) con aristas podadas)",
        "- por símbolo (fino): 3 grupo(s), 13 min declarados (ahorra 6 min; 2 importador(es) con aristas podadas)",
        "- plan con todas las aristas (lo que corre la nocturna): 5 grupo(s), 19 min declarados; este PR omite 0 grupo(s), 0 min",
        "- el modo fino no correría: soloLibre, noUsa",
        "- cálculo: 250 ms",
      ].join("\n"),
    );
    expect(r.gruposDeMas).toEqual({ estricto: [], fino: [], tipo: [] });
    expect(r.markdown).toBe(
      `### Mutación: selección por símbolo\n\n\`\`\`text\n${r.texto}\n\`\`\``,
    );
  });

  it("un grupo que el plan por símbolo suma de más sale marcado en rojo y en el resultado", () => {
    const r = informe({
      h: {
        dependenciasDelGrafo,
        ahora: ahoraDeA(0, 0),
        planificar: (e) => {
          const plan = planificador.planificar(e as never);
          return { grupos: [...plan.grupos, { grupo: "fantasma" }] };
        },
      },
    });
    expect(r.texto).toContain("- ROJO (estricto): grupos que el plan actual no tiene: fantasma");
    expect(r.texto).toContain("- ROJO (fino): grupos que el plan actual no tiene: fantasma");
    expect(r.gruposDeMas).toEqual({
      estricto: ["fantasma"],
      fino: ["fantasma"],
      tipo: [],
    });
  });

  it("con varios grupos de más, el rojo los lista separados por coma", () => {
    const r = informe({
      h: {
        dependenciasDelGrafo,
        ahora: ahoraDeA(0, 0),
        planificar: () => ({ grupos: [{ grupo: "f1" }, { grupo: "f2" }] }),
      },
    });
    expect(r.texto).toContain("- ROJO (fino): grupos que el plan actual no tiene: f1, f2");
  });

  it("el plan del PR no corre lo que solo llega por un `import type` y el informe lo cuenta como omitido; las `{ type X }` siguen", () => {
    const textos: Record<string, string> = {
      ...BASE,
      "src/soloTipo.ts": 'import type { usado } from "./c";\nexport const s = 1;\n',
      "src/enLinea.ts": 'import { type usado } from "./c";\nexport const e = 1;\n',
      "src/soloTipo.test.ts": 'import { s } from "./soloTipo";\nexport const t5 = s;\n',
      "src/enLinea.test.ts": 'import { e } from "./enLinea";\nexport const t6 = e;\n',
    };
    const tipo = (resolved: string, modulo: string, ...extra: string[]): Dep => ({
      resolved,
      module: modulo,
      dependencyTypes: ["local", "type-only", "import", ...extra],
    });
    const modulos = [
      ...MODULOS_JUGUETE,
      mod("src/soloTipo.ts", tipo("src/c.ts", "./c")),
      mod("src/enLinea.ts", tipo("src/c.ts", "./c")),
      mod("src/soloTipo.test.ts", dep("src/soloTipo.ts", "./soloTipo")),
      mod("src/enLinea.test.ts", dep("src/enLinea.ts", "./enLinea")),
    ];
    const dependencias: Dependencias = {
      ...DEPS_JUGUETE,
      "src/soloTipo.ts": [],
      "src/enLinea.ts": ["src/c.ts"],
      "src/soloTipo.test.ts": ["src/soloTipo.ts"],
      "src/enLinea.test.ts": ["src/enLinea.ts"],
    };
    const grupos: Grupo[] = [
      ...gruposDeJuguete,
      {
        grupo: "soloTipo",
        archivos: "src/soloTipo.ts",
        pruebas: "src/soloTipo.test.ts",
        minutos: 10,
        expandidos: ["src/soloTipo.ts"],
      },
      {
        grupo: "enLinea",
        archivos: "src/enLinea.ts",
        pruebas: "src/enLinea.test.ts",
        minutos: 20,
        expandidos: ["src/enLinea.ts"],
      },
    ];
    const entrada = { cambios: ["src/c.ts"], grupos, dependencias };
    const nuevo = (BASE["src/c.ts"] ?? "").replace("return 1", "return 11");
    const r = modInforme.informar({
      plan: planificador.planificar(entrada),
      entrada,
      modulos,
      leerTexto: (a) => (a === "src/c.ts" ? nuevo : (textos[a] ?? null)),
      leerBase: (a) => textos[a] ?? null,
      h: {
        dependenciasDelGrafo,
        ahora: ahoraDeA(0, 0),
        planificar: (e) => planificador.planificar(e as never),
      },
    });
    expect(r.texto).toContain("- plan actual: 6 grupo(s), 39 min declarados");
    expect(r.texto).toContain(
      "- plan con todas las aristas (lo que corre la nocturna): 7 grupo(s), 49 min declarados; este PR omite 1 grupo(s), 10 min",
    );
    expect(r.gruposDeMas["tipo"]).toEqual([]);
  });

  it("un plan completo no se compara", () => {
    const r = informe({ plan: { completo: true, motivo: "cambia X", grupos: [] } });
    expect(r.texto).toBe(
      "Selección por símbolo: el plan corre todo (cambia X); no hay nada que comparar.",
    );
    expect(r.markdown).toBe(r.texto);
    expect(r.gruposDeMas).toEqual({});
  });

  it("con más de 20 grupos salteados lista 20 y cuenta el resto", () => {
    const muchos: Grupo[] = Array.from({ length: 23 }, (_, i) => ({
      grupo: `g${String(i).padStart(2, "0")}`,
      archivos: "src/c.ts",
      minutos: 1,
      expandidos: ["src/c.ts"],
    }));
    const { leerTexto, leerBase } = cambiar({ "src/c.ts": CUERPO });
    const entrada = { cambios: ["src/c.ts"], grupos: muchos, dependencias: DEPS_JUGUETE };
    const plan = { grupos: muchos.map((g) => ({ grupo: g.grupo })) };
    const r = modInforme.informar({
      plan,
      entrada,
      modulos: MODULOS_JUGUETE,
      leerTexto,
      leerBase,
      h: { dependenciasDelGrafo, ahora: ahoraDeA(0, 0), planificar: () => ({ grupos: [] }) },
    });
    const linea = r.texto.split("\n").find((l) => l.startsWith("- el modo fino no correría")) ?? "";
    expect(linea.split(", ")).toHaveLength(20);
    expect(linea.endsWith(" y 3 más")).toBe(true);
  });

  it("sin salteados no hay línea de salteados; un grupo sin minutos cuenta 0", () => {
    const { leerTexto, leerBase } = cambiar({ "src/c.ts": CUERPO });
    const entrada = {
      cambios: ["src/c.ts"],
      grupos: [{ grupo: "x", archivos: "src/c.ts", expandidos: ["src/c.ts"] }],
      dependencias: DEPS_JUGUETE,
    };
    const r = modInforme.informar({
      plan: { grupos: [{ grupo: "x" }] },
      entrada,
      modulos: MODULOS_JUGUETE,
      leerTexto,
      leerBase,
      h: {
        dependenciasDelGrafo,
        ahora: ahoraDeA(0, 0),
        planificar: () => ({ grupos: [{ grupo: "x" }] }),
      },
    });
    expect(r.texto).not.toContain("no correría");
    expect(r.texto).toContain("- plan actual: 1 grupo(s), 0 min declarados");
  });

  it("los minutos se redondean a un decimal", () => {
    const { leerTexto, leerBase } = cambiar({ "src/c.ts": CUERPO });
    const entrada = {
      cambios: ["src/c.ts"],
      grupos: [
        { grupo: "x", archivos: "src/c.ts", minutos: 0.1, expandidos: ["src/c.ts"] },
        { grupo: "y", archivos: "src/c.ts", minutos: 0.2, expandidos: ["src/c.ts"] },
      ],
      dependencias: DEPS_JUGUETE,
    };
    const r = modInforme.informar({
      plan: { grupos: [{ grupo: "x" }, { grupo: "y" }] },
      entrada,
      modulos: MODULOS_JUGUETE,
      leerTexto,
      leerBase,
      h: { dependenciasDelGrafo, ahora: ahoraDeA(0, 0), planificar: () => ({ grupos: [] }) },
    });
    expect(r.texto).toContain("- plan actual: 2 grupo(s), 0.3 min declarados");
    expect(r.texto).toContain("(ahorra 0.3 min;");
  });
});
