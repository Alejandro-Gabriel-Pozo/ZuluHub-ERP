import { describe, expect, it, vi } from "vitest";

/**
 * `servidor/lotes-escritura-de-stock.ts` arma a mano los campos que pasa a la composición: la confirmación del aviso de lote vencido no se puede perder (el aviso volvería sin fin; DEC-STK-039).
 */
vi.mock("server-only", () => ({}));
const crudos = vi.hoisted(() => [] as unknown[]);
const sinPermiso = vi.hoisted(() => ({ activo: false, pedidas: [] as unknown[] }));
vi.mock("../../apps/web/servidor/permisos-de-la-persona", () => ({
  errorConElPermisoQueFalta: (_c: unknown, error: unknown, acciones: unknown) => {
    sinPermiso.pedidas.push(acciones);
    return Promise.resolve({ ...(error as object), nombrado: true });
  },
}));
vi.mock("../../src/composicion/lotes-escritura-web", () => ({
  corregirElLote: (_d: unknown, _c: unknown, crudo: unknown) => {
    crudos.push(crudo);
    return Promise.resolve(
      sinPermiso.activo ? { ok: false, error: { codigo: "SIN_PERMISO" } } : { ok: true, dato: {} },
    );
  },
}));
vi.mock("../../apps/web/servidor/composicion", () => ({ web: {} }));
vi.mock("../../apps/web/servidor/sesion", () => ({ dependenciasDeSesion: {} }));
vi.mock("../../apps/web/servidor/stock", () => ({ laSucursalDeStock: () => undefined }));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (hacer: (contexto: unknown) => unknown) => hacer({}),
}));
vi.mock("../../apps/web/servidor/formularios-de-caja", () => ({
  textoDe: (datos: FormData, nombre: string) => {
    const valor = datos.get(nombre);
    return typeof valor === "string" ? valor : "";
  },
  aLaLista: (r: { ok: boolean; error?: unknown }) =>
    Promise.resolve({ error: r.ok ? null : r.error }),
}));

import { corregirElLoteDeLaPagina } from "../../apps/web/servidor/lotes-escritura-de-stock";

describe("la acción de corregir un lote", () => {
  it("pasa la fecha, el detalle y la confirmación del vencido", async () => {
    const datos = new FormData();
    datos.set("vence", "2026-11-01");
    datos.set("detalle", "Mal cargado");
    datos.set("confirmarVencido", "1");
    await corregirElLoteDeLaPagina("articulo", "lote", 3, datos);
    expect(crudos).toEqual([
      {
        loteId: "lote",
        version: 3,
        vence: "2026-11-01",
        detalle: "Mal cargado",
        confirmarVencido: "1",
      },
    ]);
  });

  it("sin el permiso lo nombra (DEC-PAN-138)", async () => {
    sinPermiso.activo = true;
    expect(await corregirElLoteDeLaPagina("articulo", "lote", 3, new FormData())).toEqual({
      error: { codigo: "SIN_PERMISO", nombrado: true },
    });
    expect(sinPermiso.pedidas).toEqual([["lotes.corregir"]]);
  });
});
