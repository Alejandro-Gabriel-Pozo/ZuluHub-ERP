import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PATRON_DE_ARCHIVO } from "../../src/adaptadores/postgres/migraciones";
import { CORTE_UUID_V7, problemasDeUuidV7 } from "./uuid-v7-tablas-nuevas-apoyo";

/**
 * Regla «UUID v7 solo para tablas nuevas, nunca retroactivo» (dueño, 13/12/2026, «Si vamos con esas
 * dos cosas, uuidv7 y lo del object.keys»; ver CLAUDE.md, «Reglas que no se negocian»). Desde la
 * migración 0180 (incluida), un `CREATE TABLE` que agrega una columna `id uuid` usa
 * `DEFAULT uuidv7()` en vez de `DEFAULT gen_random_uuid()`: Postgres 18 (el que ya usamos) ordena por
 * tiempo con v7, lo que mejora la localidad del índice en una tabla que crece mucho (reservas, caja).
 * Las migraciones anteriores a 0180 y cualquier `ALTER TABLE` sobre una tabla existente NO entran: el
 * id ya emitido de una fila existente nunca se reescribe (es un cambio destructivo que nadie pidió).
 * Previene: colar una tabla nueva con el id al azar de siempre justo cuando se decidió dejar de
 * hacerlo. Cada regla trae su violación inyectada.
 */
const CARPETA = join(import.meta.dirname, "../../migraciones");
const archivosHoy: ReadonlyMap<string, string> = new Map(
  readdirSync(CARPETA)
    .filter((nombre) => PATRON_DE_ARCHIVO.test(nombre))
    .map((nombre) => [nombre, readFileSync(join(CARPETA, nombre), "utf8")]),
);

describe("UUID v7 en tablas nuevas: el repositorio real", () => {
  it("ninguna migración desde 0180 crea una tabla con el id en DEFAULT gen_random_uuid()", () => {
    expect(problemasDeUuidV7(archivosHoy)).toEqual([]);
  });
});

describe("UUID v7 en tablas nuevas: el analizador (cada caso es una violación inyectada o un no-caso)", () => {
  const CREATE_CON_V4 = `
CREATE TABLE ejemplo (
  id              uuid NOT NULL DEFAULT gen_random_uuid(),
  empresa_id      uuid NOT NULL,
  CONSTRAINT ejemplo_pkey PRIMARY KEY (id)
);`;
  const CREATE_CON_V7 = `
CREATE TABLE ejemplo (
  id              uuid NOT NULL DEFAULT uuidv7(),
  empresa_id      uuid NOT NULL,
  CONSTRAINT ejemplo_pkey PRIMARY KEY (id)
);`;

  it("violación inyectada: una migración 0180 (el corte) con un CREATE TABLE en v4 falla", () => {
    const archivos = new Map([["0180_ejemplo.sql", CREATE_CON_V4]]);
    expect(problemasDeUuidV7(archivos)).toEqual([
      expect.stringContaining(
        "0180_ejemplo.sql: CREATE TABLE ejemplo usa DEFAULT gen_random_uuid()",
      ),
    ]);
  });

  it("una migración 0180 con el CREATE TABLE ya en uuidv7() no tiene problema", () => {
    const archivos = new Map([["0180_ejemplo.sql", CREATE_CON_V7]]);
    expect(problemasDeUuidV7(archivos)).toEqual([]);
  });

  it("una migración ANTERIOR al corte con gen_random_uuid() no se toca (nunca retroactivo)", () => {
    const archivos = new Map([["0179_antes_del_corte.sql", CREATE_CON_V4]]);
    expect(problemasDeUuidV7(archivos)).toEqual([]);
  });

  it("un ALTER TABLE con gen_random_uuid() en una migración posterior al corte no es una tabla nueva: no falla", () => {
    const alter = `
ALTER TABLE ejemplo_existente
  ALTER COLUMN otra_columna SET DEFAULT gen_random_uuid();`;
    const archivos = new Map([["0181_alter.sql", alter]]);
    expect(problemasDeUuidV7(archivos)).toEqual([]);
  });

  it("dos CREATE TABLE en el mismo archivo: solo el que está en v4 cuenta como problema", () => {
    const archivos = new Map([["0180_dos_tablas.sql", `${CREATE_CON_V7}\n${CREATE_CON_V4}`]]);
    expect(problemasDeUuidV7(archivos)).toEqual([
      expect.stringContaining(
        "0180_dos_tablas.sql: CREATE TABLE ejemplo usa DEFAULT gen_random_uuid()",
      ),
    ]);
  });

  it("el DEFAULT de una columna que no se llama `id` (una referencia, no la clave) no cuenta", () => {
    const otraColumna = `
CREATE TABLE ejemplo (
  id              uuid NOT NULL DEFAULT uuidv7(),
  otro_id         uuid NOT NULL DEFAULT gen_random_uuid(),
  CONSTRAINT ejemplo_pkey PRIMARY KEY (id)
);`;
    const archivos = new Map([["0180_otra_columna.sql", otraColumna]]);
    expect(problemasDeUuidV7(archivos)).toEqual([]);
  });

  it("el corte es 0180", () => {
    expect(CORTE_UUID_V7).toBe("0180");
  });
});
