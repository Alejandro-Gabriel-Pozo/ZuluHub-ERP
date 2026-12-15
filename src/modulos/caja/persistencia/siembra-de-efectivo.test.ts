import type { Kysely } from "kysely";
import { describe, expect, it } from "vitest";
import { empresaId } from "../../../primitivas/identificadores/marca";
import type { CajaDb } from "./esquema";
import { crearSiembraDeEfectivo } from "./siembra-de-efectivo";

/** Una base de mentira que solo anota lo que se inserta: lo que se prueba es el id y la forma de la fila. */
function baseQueAnota() {
  const filas: Record<string, unknown>[] = [];
  const db = {
    insertInto: (tabla: string) => ({
      values: (fila: Record<string, unknown>) => ({
        execute: () => {
          filas.push({ tabla, ...fila });
          return Promise.resolve([]);
        },
      }),
    }),
  } as unknown as Kysely<CajaDb>;
  return { db, filas };
}

describe("siembra del Efectivo de una empresa", () => {
  const A = empresaId("5b1c2f0e-9a4d-4c55-8f3e-0a1b2c3d4e5f");
  const B = empresaId("6c2d3a1f-0b5e-4d66-9a4f-1b2c3d4e5f60");

  it("el id sale de la empresa: el mismo para la misma, distinto entre dos, con forma de UUID versión 8", async () => {
    const { db } = baseQueAnota();
    const siembra = crearSiembraDeEfectivo(db);
    const primero = await siembra.sembrar(A);
    const repetido = await siembra.sembrar(A);
    const otro = await siembra.sembrar(B);
    expect(repetido).toBe(primero);
    expect(otro).not.toBe(primero);
    for (const id of [primero, otro]) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
    expect(primero).not.toBe(A);
  });

  it("inserta solo el Efectivo, sin nombre, de esa empresa", async () => {
    const { db, filas } = baseQueAnota();
    const id = await crearSiembraDeEfectivo(db).sembrar(A);
    expect(filas).toEqual([
      { tabla: "medio_de_pago", id, empresa_id: A, tipo: "EFECTIVO", nombre: null },
    ]);
  });
});
