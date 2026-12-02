import { describe, expect, it, vi } from "vitest";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  compararLasVersionesDeLaReceta,
  type DependenciasDeCompararVersionesWeb,
} from "./comparar-versiones-web";

/**
 * Comparar versiones con consultas de mentira: una entrada mala (id que no es uuid, número que no es entero positivo) no llega a consultar y es «no encontrado»; la comparación y el error del guard
 * pasan; un defecto sale sin detalle. Con la base real se prueba en `test/integracion/stock-receta-comparar-versiones.test.ts`.
 */

const ID = "0d9b7a40-5c1e-4a52-9b6f-3f8d2a1c7e90";
const contexto = { empresaId: "e-1" } as never;

function dependencias(compararVersiones: unknown) {
  const registrados: string[] = [];
  const d = {
    consultas: () => ({ compararVersiones }),
    respuesta: { registrar: (detalle: string) => registrados.push(detalle) },
  } as unknown as DependenciasDeCompararVersionesWeb;
  return { d, registrados };
}

describe("compararLasVersionesDeLaReceta", () => {
  it.each([
    ["un id que no es uuid", "x", 1, 2],
    ["una versión en cero", ID, 0, 2],
    ["una versión negativa", ID, 1, -1],
    ["una versión con decimales", ID, 1.5, 2],
    ["una versión fuera del rango seguro", ID, 1, Number.MAX_SAFE_INTEGER + 1],
    ["una versión que no es un número", ID, 1, Number.NaN],
  ])("%s no consulta y es «no encontrado»", async (_caso, productoId, desde, hasta) => {
    const compararVersiones = vi.fn();
    const { d } = dependencias(compararVersiones);
    expect(await compararLasVersionesDeLaReceta(d, contexto, { productoId, desde, hasta })).toEqual(
      { ok: true, dato: null },
    );
    expect(compararVersiones).not.toHaveBeenCalled();
  });

  it("pide exactamente lo que llegó y devuelve la comparación tal cual", async () => {
    const comparacion = { productoId: ID, desde: 2, hasta: 3, cambios: [] };
    const compararVersiones = vi.fn().mockResolvedValue(ok(comparacion));
    const { d } = dependencias(compararVersiones);
    const r = await compararLasVersionesDeLaReceta(d, contexto, {
      productoId: ID,
      desde: 2,
      hasta: 3,
    });
    expect(compararVersiones).toHaveBeenCalledWith(contexto, {
      productoId: ID,
      desde: 2,
      hasta: 3,
    });
    expect(r).toEqual({ ok: true, dato: comparacion });
  });

  it("una versión que no existe (la consulta dice null) es «no encontrado»", async () => {
    const { d } = dependencias(vi.fn().mockResolvedValue(ok(null)));
    expect(
      await compararLasVersionesDeLaReceta(d, contexto, { productoId: ID, desde: 1, hasta: 9 }),
    ).toEqual({ ok: true, dato: null });
  });

  it("un rechazo del guard pasa y un defecto sale sin detalle", async () => {
    const sinPermiso = dependencias(vi.fn().mockResolvedValue(err("SIN_PERMISO")));
    expect(
      await compararLasVersionesDeLaReceta(sinPermiso.d, contexto, {
        productoId: ID,
        desde: 1,
        hasta: 2,
      }),
    ).toMatchObject({ ok: false, error: { codigo: "SIN_PERMISO" } });
    const roto = dependencias(vi.fn().mockRejectedValue(new Error("secreto de la base")));
    const r = await compararLasVersionesDeLaReceta(roto.d, contexto, {
      productoId: ID,
      desde: 1,
      hasta: 2,
    });
    expect(r).toMatchObject({ ok: false, error: { codigo: "ERROR_INTERNO" } });
    expect(Object.keys((r as { error: object }).error)).not.toContain("detalle");
    expect(roto.registrados.length).toBe(1);
  });
});
