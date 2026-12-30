import { describe, expect, it, vi } from "vitest";

/**
 * `servidor/lotes-escritura-de-stock.ts` arma a mano los campos que pasa a la composición: la confirmación del aviso de lote vencido no se puede perder (el aviso volvería sin fin; DEC-STK-039).
 */
vi.mock("server-only", () => ({}));
const crudos = vi.hoisted(() => [] as unknown[]);
vi.mock("../../src/composicion/lotes-escritura-web", () => ({
  corregirElLote: (_d: unknown, _c: unknown, crudo: unknown) => {
    crudos.push(crudo);
    return Promise.resolve({ ok: true, dato: {} });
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
  aLaLista: () => Promise.resolve({ error: null }),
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
});
