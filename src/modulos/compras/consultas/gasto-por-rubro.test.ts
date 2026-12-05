import { describe, expect, it } from "vitest";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { Lector } from "./comun";
import { armarConsultasDelGastoPorRubro } from "./gasto-por-rubro";

describe("gastoPorRubroSucursalYMes: qué le pide al guard", () => {
  const rechaza = (pedidas: unknown[]) =>
    ((_c: unknown, acciones: unknown) => {
      pedidas.push(acciones);
      // El guard rechaza: el trabajo no se ejecuta.
      return Promise.resolve({ ok: false, error: "SIN_PERMISO" });
    }) as unknown as Lector;
  const entrada = { desde: "2026-10-01", hasta: "2026-10-31" };

  it("la pantalla exige gastos.ver Y costos.ver (lleva importes) y nada se lee si el guard rechaza", async () => {
    const pedidas: unknown[] = [];
    const consultas = armarConsultasDelGastoPorRubro(rechaza(pedidas), undefined);
    const r = await consultas.gastoPorRubroSucursalYMes({} as ContextoOperativo, entrada);
    expect(pedidas).toEqual([["gastos.ver", "costos.ver"]]);
    expect(r).toEqual({ ok: false, error: "SIN_PERMISO" });
  });

  it("el Excel suma compras.exportar", async () => {
    const pedidas: unknown[] = [];
    const consultas = armarConsultasDelGastoPorRubro(rechaza(pedidas), undefined);
    const r = await consultas.exportarGastoPorRubroSucursalYMes({} as ContextoOperativo, entrada);
    expect(pedidas).toEqual([["gastos.ver", "costos.ver", "compras.exportar"]]);
    expect(r).toEqual({ ok: false, error: "SIN_PERMISO" });
  });
});
