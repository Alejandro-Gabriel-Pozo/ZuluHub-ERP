import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, expectTypeOf, it } from "vitest";
import { CATALOGO_DE_MODULOS, type ClaveAccion } from "./catalogo";
import { MODULO_DE_ADMINISTRACION } from "./catalogo-administracion";
import { MODULO_DE_CAJA } from "./catalogo-caja";
import { MODULO_DE_CATALOGO } from "./catalogo-catalogo";
import { MODULO_DE_CIERRE } from "./catalogo-cierre";
import { MODULO_DE_CLIENTES } from "./catalogo-clientes";
import { MODULO_DE_FACTURACION } from "./catalogo-facturacion";
import { MODULO_DE_STOCK } from "./catalogo-stock";
import { MODULO_DE_VENTAS } from "./catalogo-ventas";
import { MODULO_DE_VIDRIERA } from "./catalogo-vidriera";

/**
 * Datos congelados, UNO POR MÓDULO: cada archivo de `congelado/` es la definición de un módulo de `CATALOGO_DE_MODULOS` serializada tal como se mudó a su archivo (E-3; antes era una sola línea con todo el catálogo, y dos
 * pull requests que tocaban módulos distintos chocaban SIEMPRE en esa línea). Previene: una acción, un efecto, un `requiere` o un estado cambiado, perdido o reordenado al mudar un módulo de archivo (la igualdad incluye
 * el orden de las claves) SIN que dos módulos distintos compartan una línea de diff. Un cambio en un módulo toca solo el archivo de ese módulo; un módulo nuevo suma su archivo y un nombre a `ORDEN_DE_MODULOS`.
 * Para regenerar los archivos tras un cambio a propósito: `ACTUALIZAR_CONGELADO=1 npx vitest run --project node src/capacidades/modulos/catalogo.partes.test.ts` y después `npx prettier --write src/capacidades/modulos/congelado`.
 * La comparación es sobre el JSON leído (no sobre el texto), así que el formato de Prettier no la afecta.
 */
const CARPETA_CONGELADA = join(import.meta.dirname, "congelado");

/** Los módulos del catálogo EN EL ORDEN de `CATALOGO_DE_MODULOS` (el orden de las claves es parte de lo congelado). */
const ORDEN_DE_MODULOS = [
  "administracion",
  "facturacion",
  "catalogo",
  "vidriera",
  "stock",
  "caja",
  "cierre",
  "ventas",
  "comandas",
  "salon",
  "clientes",
  "compras",
  "cuenta_corriente",
  "produccion",
  "venta_sin_emision",
  "reservas",
  "turnos",
  "consultas_de_alojamiento",
  "presupuestos",
  "abonos",
] as const;

const rutaDe = (modulo: string): string => join(CARPETA_CONGELADA, `${modulo}.json`);

const FORMA_DE_UN_MODULO = [
  "estado",
  "obligatorio",
  "requiere",
  "usaSiExiste",
  "datosRequeridos",
  "implementadoPor",
  "acciones",
].sort();

/** Los módulos que `catalogo.ts` no escribe adentro: cada uno en su archivo. */
const PARTES: Readonly<Record<string, object>> = {
  administracion: MODULO_DE_ADMINISTRACION,
  facturacion: MODULO_DE_FACTURACION,
  catalogo: MODULO_DE_CATALOGO,
  vidriera: MODULO_DE_VIDRIERA,
  stock: MODULO_DE_STOCK,
  caja: MODULO_DE_CAJA,
  cierre: MODULO_DE_CIERRE,
  ventas: MODULO_DE_VENTAS,
  clientes: MODULO_DE_CLIENTES,
};

/** Las claves de un módulo que no son de la forma de un módulo (vacío si la forma es exacta). */
function problemasDeForma(modulo: object): string[] {
  const claves = Object.keys(modulo).sort();
  return claves.join() === FORMA_DE_UN_MODULO.join()
    ? []
    : [`claves ${claves.join(", ")} en vez de ${FORMA_DE_UN_MODULO.join(", ")}`];
}

/** Las acciones que figuran en más de un módulo. */
function accionesRepetidas(modulos: Readonly<Record<string, { acciones: object }>>): string[] {
  const vistas = new Set<string>();
  const repetidas = new Set<string>();
  for (const modulo of Object.values(modulos)) {
    for (const accion of Object.keys(modulo.acciones)) {
      if (vistas.has(accion)) repetidas.add(accion);
      vistas.add(accion);
    }
  }
  return [...repetidas];
}

describe("el catálogo de módulos partido en archivos", () => {
  it.skipIf(process.env["ACTUALIZAR_CONGELADO"] !== "1")(
    "regenera los archivos congelados (solo con ACTUALIZAR_CONGELADO=1)",
    () => {
      mkdirSync(CARPETA_CONGELADA, { recursive: true });
      for (const modulo of ORDEN_DE_MODULOS) {
        writeFileSync(rutaDe(modulo), `${JSON.stringify(CATALOGO_DE_MODULOS[modulo], null, 2)}\n`);
      }
    },
  );

  it("los módulos del catálogo son estos y en este orden", () => {
    expect(Object.keys(CATALOGO_DE_MODULOS)).toEqual([...ORDEN_DE_MODULOS]);
  });

  it.each(ORDEN_DE_MODULOS.map((modulo) => ({ modulo })))(
    "el módulo «$modulo» es idéntico, con el orden de claves, a su archivo congelado",
    ({ modulo }) => {
      const congelado: unknown = JSON.parse(readFileSync(rutaDe(modulo), "utf8"));
      expect(JSON.stringify(CATALOGO_DE_MODULOS[modulo])).toBe(JSON.stringify(congelado));
    },
  );

  it("no sobra ni falta ningún archivo congelado (uno por módulo)", () => {
    const esperados = ORDEN_DE_MODULOS.map((modulo) => `${modulo}.json`).sort();
    expect(readdirSync(CARPETA_CONGELADA).sort()).toEqual(esperados);
  });

  it("cada parte es un solo módulo con la forma de un módulo", () => {
    expect(Object.keys(PARTES)).toHaveLength(9);
    for (const [nombre, modulo] of Object.entries(PARTES)) {
      expect(problemasDeForma(modulo), nombre).toEqual([]);
    }
  });

  it("detecta un módulo de mentira sin acciones", () => {
    expect(problemasDeForma({ estado: "disponible" })).toHaveLength(1);
    expect(problemasDeForma({ ...MODULO_DE_CIERRE, extra: true })).toHaveLength(1);
  });

  it("ninguna acción vive en dos módulos", () => {
    expect(accionesRepetidas(CATALOGO_DE_MODULOS)).toEqual([]);
  });

  it("detecta una acción repetida en dos módulos", () => {
    const repetida = {
      a: { acciones: { "x.ver": 1 } },
      b: { acciones: { "x.ver": 1, "y.ver": 1 } },
    };
    expect(accionesRepetidas(repetida)).toEqual(["x.ver"]);
  });

  it("ClaveAccion sigue cerrada: no se ensancha a cualquier texto", () => {
    expectTypeOf<string>().not.toEqualTypeOf<ClaveAccion>();
    expectTypeOf<"no.existe">().not.toExtend<ClaveAccion>();
    expectTypeOf<"stock.ver">().toExtend<ClaveAccion>();
  });
});
