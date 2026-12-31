import { describe, expect, it, vi } from "vitest";

/**
 * `servidor/produccion.ts` arma a mano lo que pasa a la composición al anular una orden: la confirmación de «Va a quedar en negativo» no se puede perder (el aviso volvería sin fin; DEC-STK-040).
 */
vi.mock("server-only", () => ({}));
const crudos = vi.hoisted(() => [] as unknown[]);
const sinPermiso = vi.hoisted(() => ({ activo: false, pedidas: [] as unknown[] }));
vi.mock("../../apps/web/servidor/permisos-de-la-persona", () => ({
  errorConElPermisoQueFalta: (_c: unknown, error: unknown, acciones: unknown) => {
    sinPermiso.pedidas.push(acciones);
    return Promise.resolve(error);
  },
}));
vi.mock("../../src/composicion/produccion-web", () => ({
  anularLaOrden: (_d: unknown, _c: unknown, crudo: unknown) => {
    crudos.push(crudo);
    return Promise.resolve(
      sinPermiso.activo ? { ok: false, error: { codigo: "SIN_PERMISO" } } : { ok: true, dato: {} },
    );
  },
}));
vi.mock("../../apps/web/servidor/composicion", () => ({ web: {} }));
vi.mock("../../apps/web/servidor/sesion", () => ({ dependenciasDeSesion: {} }));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (hacer: (contexto: unknown) => unknown) => hacer({}),
}));
vi.mock("next/navigation", () => ({ redirect: () => undefined }));

import { anularLaOrdenDeLaFicha } from "../../apps/web/servidor/produccion";

describe("la acción de anular una orden", () => {
  it("pasa el motivo y la confirmación del negativo", async () => {
    const datos = new FormData();
    datos.set("motivo", "Salió mal");
    datos.set("confirmar", "1");
    await anularLaOrdenDeLaFicha("orden", datos);
    expect(crudos).toEqual([{ ordenId: "orden", motivo: "Salió mal", confirmar: "1" }]);
  });

  it("sin el permiso pide que se nombre cuál falta (DEC-PAN-138)", async () => {
    sinPermiso.activo = true;
    await anularLaOrdenDeLaFicha("orden", new FormData());
    expect(sinPermiso.pedidas).toEqual([["transformaciones.anular"]]);
  });
});
