import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  idDeMateriaPrima,
  leerMateriasPrimas,
  mapaDeIdsDeMateriasPrimas,
} from "../../scripts/materias-primas-de-cliente";

const EMPRESA_A = "11111111-1111-4111-8111-111111111111";
const EMPRESA_B = "22222222-2222-4222-8222-222222222222";

const variante = () => ({
  original: "ACEITE",
  compra: "Botella (500 ml)",
  conteo: "Botella (Unidad)",
  factor: "1 Botella = 0.5 L",
});
const producto = (n: number, nombre: string, extra: Record<string, unknown> = {}) => ({
  n,
  nombre,
  rubro: "Aceites y grasas",
  clase: "MATERIA_PRIMA",
  tipoDeControl: "Volumen",
  unidadBase: "LITRO",
  variantes: [variante()],
  ...extra,
});
const archivo = () => ({
  productos: [
    producto(1, "ACEITE DE OLIVA"),
    producto(2, "HARINA 000", { tipoDeControl: "Peso", unidadBase: "KILOGRAMO" }),
  ],
});
const problemasDe = (crudo: unknown): readonly string[] => {
  const r = leerMateriasPrimas(crudo);
  return r.ok ? [] : r.problemas;
};

describe("el archivo real del cliente", () => {
  const real = JSON.parse(
    readFileSync(
      join(import.meta.dirname, "../../scripts/clientes/hdn-materias-primas.json"),
      "utf8",
    ),
  ) as unknown;

  it("es válido: todos sus productos se leen, con clase y nombre únicos (las cuentas salen del archivo)", () => {
    const r = leerMateriasPrimas(real);
    expect(r.ok ? [] : r.problemas).toEqual([]);
    if (!r.ok) return;
    const p = r.materiasPrimas.productos;
    const crudos = (real as { productos: { clase: string }[] }).productos;
    expect(p.length).toBeGreaterThan(0);
    expect(p).toHaveLength(crudos.length);
    for (const clase of ["MATERIA_PRIMA", "REVENTA"]) {
      expect(p.filter((x) => x.claseDeUso === clase)).toHaveLength(
        crudos.filter((x) => x.clase === clase).length,
      );
    }
    expect(new Set(p.map((x) => x.clave)).size).toBe(p.length);
  });

  it("los ids salen de la empresa y del nombre, no del orden del archivo", () => {
    const r = leerMateriasPrimas(real);
    if (!r.ok) throw new Error("el archivo real no es válido");
    const mapa = mapaDeIdsDeMateriasPrimas(EMPRESA_A, r.materiasPrimas);
    const total = r.materiasPrimas.productos.length;
    expect(Object.keys(mapa)).toHaveLength(total);
    expect(new Set(Object.values(mapa)).size).toBe(total);
    // Otro orden del mismo archivo = los mismos ids.
    const invertido = { productos: [...(real as { productos: unknown[] }).productos].reverse() };
    const r2 = leerMateriasPrimas(invertido);
    if (!r2.ok) throw new Error("no es válido");
    expect(mapaDeIdsDeMateriasPrimas(EMPRESA_A, r2.materiasPrimas)).toEqual(mapa);
  });
});

describe("leerMateriasPrimas", () => {
  it("lee un archivo válido y lleva el nombre canónico y su clave", () => {
    const r = leerMateriasPrimas(archivo());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.materiasPrimas.productos[0]).toEqual({
      clave: "aceite de oliva",
      nombre: "ACEITE DE OLIVA",
      claseDeUso: "MATERIA_PRIMA",
      unidadBaseId: "LITRO",
    });
  });

  it.each<[string, (a: ReturnType<typeof archivo>) => unknown, string]>([
    ["no es un objeto", () => [], "tiene que ser un objeto"],
    [
      "campo de más en la raíz",
      (a) => ({ ...a, version: 1 }),
      "«version» no es un campo permitido",
    ],
    ["sin productos", () => ({ productos: [] }), "entre 1 y"],
    ["productos no es lista", () => ({ productos: {} }), "tiene que ser una lista"],
    [
      "campo de más en un producto",
      (a) => ({ productos: [{ ...a.productos[0], precio: "1" }] }),
      "«precio» no es un campo permitido",
    ],
    ["falta un campo", (a) => ({ productos: [{ ...a.productos[0], rubro: undefined }] }), "rubro"],
    [
      "n repetido",
      (a) => ({ productos: [a.productos[0], { ...a.productos[1], n: 1 }] }),
      "repetido",
    ],
    ["n no entero", (a) => ({ productos: [{ ...a.productos[0], n: 1.5 }] }), ".n:"],
    [
      "nombre repetido sin distinguir mayúsculas",
      (a) => ({
        productos: [a.productos[0], { ...a.productos[1], n: 9, nombre: "aceite de oliva" }],
      }),
      "está repetido",
    ],
    ["nombre vacío", (a) => ({ productos: [{ ...a.productos[0], nombre: "  " }] }), ".nombre:"],
    [
      "nombre con fórmula",
      (a) => ({ productos: [{ ...a.productos[0], nombre: "=SUMA(1)" }] }),
      ".nombre:",
    ],
    [
      "clase que no se carga",
      (a) => ({ productos: [{ ...a.productos[0], clase: "ELABORADO" }] }),
      ".clase:",
    ],
    [
      "clase inexistente",
      (a) => ({ productos: [{ ...a.productos[0], clase: "OTRA" }] }),
      ".clase:",
    ],
    [
      "tipo de control desconocido",
      (a) => ({ productos: [{ ...a.productos[0], tipoDeControl: "Mágico" }] }),
      ".tipoDeControl:",
    ],
    [
      "unidad fuera de la lista",
      (a) => ({ productos: [{ ...a.productos[0], unidadBase: "PIZCA" }] }),
      ".unidadBase:",
    ],
    [
      "unidad de otra dimensión que el tipo de control",
      (a) => ({ productos: [{ ...a.productos[0], unidadBase: "KILOGRAMO" }] }),
      "no corresponde al tipo de control",
    ],
    [
      "unidad heredada de Object.prototype",
      (a) => ({ productos: [{ ...a.productos[0], unidadBase: "constructor" }] }),
      ".unidadBase:",
    ],
    [
      "variantes no es lista",
      (a) => ({ productos: [{ ...a.productos[0], variantes: "x" }] }),
      ".variantes:",
    ],
    [
      "campo de más en una variante",
      (a) => ({ productos: [{ ...a.productos[0], variantes: [{ ...variante(), extra: "x" }] }] }),
      "«extra» no es un campo permitido",
    ],
    [
      "texto de variante vacío",
      (a) => ({ productos: [{ ...a.productos[0], variantes: [{ ...variante(), compra: "" }] }] }),
      ".compra:",
    ],
  ])("rechaza: %s", (_nombre, romper, fragmento) => {
    const problemas = problemasDe(romper(archivo()));
    expect(problemas.length).toBeGreaterThan(0);
    expect(problemas.join("\n")).toContain(fragmento);
  });

  it("informa todos los problemas juntos y no devuelve productos a medias", () => {
    const r = leerMateriasPrimas({
      productos: [producto(1, "A", { clase: "X" }), producto(2, "B", { unidadBase: "Y" })],
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problemas.length).toBeGreaterThanOrEqual(2);
  });
});

describe("idDeMateriaPrima", () => {
  it("es determinista, distinto por empresa y por clave", () => {
    const a = idDeMateriaPrima(EMPRESA_A, "harina 000");
    expect(idDeMateriaPrima(EMPRESA_A, "harina 000")).toBe(a);
    expect(idDeMateriaPrima(EMPRESA_B, "harina 000")).not.toBe(a);
    expect(idDeMateriaPrima(EMPRESA_A, "harina 0000")).not.toBe(a);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
