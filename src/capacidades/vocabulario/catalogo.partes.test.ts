import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, expectTypeOf, it } from "vitest";
import { CATALOGO_DE_TEXTOS, type ClaveDeTexto } from "./catalogo";
import { TEXTOS_DE_CAJA } from "./catalogo-caja";
import { TEXTOS_DE_CARTA_PUBLICA } from "./catalogo-carta-publica";
import { TEXTOS_DE_CATALOGO } from "./catalogo-catalogo";
import { TEXTOS_DE_CIERRE } from "./catalogo-cierre";
import { TEXTOS_DE_CLIENTES } from "./catalogo-clientes";
import { TEXTOS_DE_COMANDAS } from "./catalogo-comandas";
import { TEXTOS_DE_COMPRAS } from "./catalogo-compras";
import { TEXTOS_DE_COMPRAS_COSTO } from "./catalogo-compras-costo";
import { TEXTOS_DE_CUENTA_CORRIENTE } from "./catalogo-cuenta_corriente";
import { TEXTOS_DE_FISCAL_CONFIGURACION } from "./catalogo-fiscal-configuracion";
import { TEXTOS_DE_FISCAL_EMITIR } from "./catalogo-fiscal-emitir";
import { TEXTOS_DE_FISCAL_IMPRIMIR } from "./catalogo-fiscal-imprimir";
import { TEXTOS_DE_FISCAL_PANTALLAS } from "./catalogo-fiscal-pantallas";
import { TEXTOS_DE_FISCAL } from "./catalogo-fiscal";
import { TEXTOS_DE_LOTES } from "./catalogo-lotes";
import { TEXTOS_DEL_NUCLEO } from "./catalogo-nucleo";
import { TEXTOS_DE_PRODUCCION } from "./catalogo-produccion";
import { TEXTOS_DE_PRESUPUESTOS } from "./catalogo-presupuestos";
import { TEXTOS_DE_RESERVAS } from "./catalogo-reservas";
import { TEXTOS_DE_SALON } from "./catalogo-salon";
import { TEXTOS_DE_SESION_Y_EMPRESA } from "./catalogo-sesion-y-empresa";
import { TEXTOS_DE_STOCK } from "./catalogo-stock";
import { TEXTOS_DE_ADMINISTRACION } from "./catalogo-administracion";
import { TEXTOS_DE_USUARIOS } from "./catalogo-usuarios";
import { TEXTOS_DE_VENTAS } from "./catalogo-ventas";
import { TEXTOS_DE_VENTA_SIN_EMISION } from "./catalogo-venta_sin_emision";
import { TEXTOS_DE_VENTA_SIN_EMISION_IMPORTAR } from "./catalogo-venta_sin_emision-importar";
import { TEXTOS_DE_VENTA_SIN_EMISION_COBROS } from "./catalogo-venta_sin_emision-cobros";

/**
 * Datos congelados, UNO POR PARTE: cada archivo de `congelado/` es la parte del catálogo (`catalogo-<nombre>.ts`) serializada tal como se mudó a su archivo (E-3b; antes era una sola línea de 210 KB con todo el
 * catálogo, y dos pull requests que agregaban textos en módulos distintos chocaban SIEMPRE en esa línea). Previene: un texto cambiado, perdido, duplicado o reordenado al mudarlo (la igualdad incluye el orden de las
 * claves y todos los atributos: largo, marcadores, usos y fuente) SIN que dos módulos distintos compartan una línea de diff. Un texto nuevo en un módulo toca solo el archivo de ese módulo.
 * Para regenerar los archivos tras agregar o cambiar textos a propósito: `ACTUALIZAR_CONGELADO=1 npx vitest run --project node src/capacidades/vocabulario/catalogo.partes.test.ts` y después `npx prettier --write src/capacidades/vocabulario/congelado`.
 * La comparación es sobre el JSON leído (no sobre el texto), así que el formato de Prettier no la afecta.
 */
const CARPETA_CONGELADA = join(import.meta.dirname, "congelado");

/** Todas las partes que `CATALOGO_DE_TEXTOS` junta con un spread, EN EL ORDEN del spread de `catalogo.ts` (el orden de las claves del catálogo es parte de lo congelado). */
const PARTES: ReadonlyArray<readonly [string, object]> = [
  ["nucleo", TEXTOS_DEL_NUCLEO],
  ["carta-publica", TEXTOS_DE_CARTA_PUBLICA],
  ["sesion-y-empresa", TEXTOS_DE_SESION_Y_EMPRESA],
  ["fiscal", TEXTOS_DE_FISCAL],
  ["fiscal-pantallas", TEXTOS_DE_FISCAL_PANTALLAS],
  ["fiscal-configuracion", TEXTOS_DE_FISCAL_CONFIGURACION],
  ["fiscal-emitir", TEXTOS_DE_FISCAL_EMITIR],
  ["fiscal-imprimir", TEXTOS_DE_FISCAL_IMPRIMIR],
  ["catalogo", TEXTOS_DE_CATALOGO],
  ["caja", TEXTOS_DE_CAJA],
  ["cierre", TEXTOS_DE_CIERRE],
  ["ventas", TEXTOS_DE_VENTAS],
  ["venta_sin_emision", TEXTOS_DE_VENTA_SIN_EMISION],
  ["venta_sin_emision-importar", TEXTOS_DE_VENTA_SIN_EMISION_IMPORTAR],
  ["venta_sin_emision-cobros", TEXTOS_DE_VENTA_SIN_EMISION_COBROS],
  ["stock", TEXTOS_DE_STOCK],
  ["produccion", TEXTOS_DE_PRODUCCION],
  ["cuenta_corriente", TEXTOS_DE_CUENTA_CORRIENTE],
  ["lotes", TEXTOS_DE_LOTES],
  ["salon", TEXTOS_DE_SALON],
  ["presupuestos", TEXTOS_DE_PRESUPUESTOS],
  ["reservas", TEXTOS_DE_RESERVAS],
  ["comandas", TEXTOS_DE_COMANDAS],
  ["clientes", TEXTOS_DE_CLIENTES],
  ["compras", TEXTOS_DE_COMPRAS],
  ["compras-costo", TEXTOS_DE_COMPRAS_COSTO],
  ["usuarios", TEXTOS_DE_USUARIOS],
  ["administracion", TEXTOS_DE_ADMINISTRACION],
];

const rutaDe = (nombre: string): string => join(CARPETA_CONGELADA, `${nombre}.json`);

/** Las claves que figuran en más de una parte (un spread posterior pisaría a otro en silencio). */
function clavesRepetidas(partes: readonly object[]): string[] {
  const vistas = new Set<string>();
  const repetidas = new Set<string>();
  for (const parte of partes) {
    for (const clave of Object.keys(parte)) {
      if (vistas.has(clave)) repetidas.add(clave);
      vistas.add(clave);
    }
  }
  return [...repetidas];
}

describe("el catálogo de textos partido en archivos", () => {
  it.skipIf(process.env["ACTUALIZAR_CONGELADO"] !== "1")(
    "regenera los archivos congelados (solo con ACTUALIZAR_CONGELADO=1)",
    () => {
      mkdirSync(CARPETA_CONGELADA, { recursive: true });
      for (const [nombre, parte] of PARTES) {
        writeFileSync(rutaDe(nombre), `${JSON.stringify(parte, null, 2)}\n`);
      }
    },
  );

  it.each(PARTES.map(([nombre, parte]) => ({ nombre, parte })))(
    "la parte «$nombre» es idéntica, con el orden de claves, a su archivo congelado",
    ({ nombre, parte }) => {
      const congelada: unknown = JSON.parse(readFileSync(rutaDe(nombre), "utf8"));
      expect(JSON.stringify(parte)).toBe(JSON.stringify(congelada));
    },
  );

  it("no sobra ni falta ningún archivo congelado (uno por parte)", () => {
    const esperados = PARTES.map(([nombre]) => `${nombre}.json`).sort();
    expect(readdirSync(CARPETA_CONGELADA).sort()).toEqual(esperados);
  });

  it("el catálogo es exactamente las partes, juntas en este orden", () => {
    const juntas = Object.assign({}, ...PARTES.map(([, parte]) => parte)) as object;
    expect(JSON.stringify(CATALOGO_DE_TEXTOS)).toBe(JSON.stringify(juntas));
  });

  it("ninguna clave vive en dos archivos y las partes suman todo el catálogo", () => {
    const objetos = PARTES.map(([, parte]) => parte);
    expect(PARTES).toHaveLength(28);
    expect(clavesRepetidas(objetos)).toEqual([]);
    const suma = objetos.reduce<number>((n, parte) => n + Object.keys(parte).length, 0);
    expect(suma).toBe(Object.keys(CATALOGO_DE_TEXTOS).length);
  });

  it("detecta una clave repetida en dos partes", () => {
    const repetida = [{ "a.b": 1 }, { "a.b": 2, "a.c": 3 }];
    expect(clavesRepetidas(repetida)).toEqual(["a.b"]);
  });

  it("ClaveDeTexto sigue cerrada: no se ensancha a cualquier texto", () => {
    expectTypeOf<string>().not.toEqualTypeOf<ClaveDeTexto>();
    expectTypeOf<"clave.que.no.existe">().not.toExtend<ClaveDeTexto>();
  });
});
