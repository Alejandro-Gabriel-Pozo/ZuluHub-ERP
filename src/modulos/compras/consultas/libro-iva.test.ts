import { describe, expect, it } from "vitest";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { armarConsultasDelLibroIva } from "./libro-iva";
import type { Lector } from "./comun";

describe("libroIvaCompras: qué le pide al guard", () => {
  it("exige compras.exportar Y costos.ver (el libro lleva importes), y nada se lee si el guard rechaza", async () => {
    const pedidas: unknown[] = [];
    const leer = ((_c: unknown, acciones: unknown) => {
      pedidas.push(acciones);
      // El guard rechaza: el trabajo no se ejecuta.
      return Promise.resolve({ ok: false, error: "SIN_PERMISO" });
    }) as unknown as Lector;
    const consultas = armarConsultasDelLibroIva(leer);
    const r = await consultas.libroIvaCompras({} as ContextoOperativo, {
      desde: "2026-10-01",
      hasta: "2026-10-31",
    });
    expect(pedidas).toEqual([["compras.exportar", "costos.ver"]]);
    expect(r).toEqual({ ok: false, error: "SIN_PERMISO" });
  });
});
