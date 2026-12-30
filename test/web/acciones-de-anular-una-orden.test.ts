import { describe, expect, it, vi } from "vitest";

/**
 * `servidor/produccion.ts` arma a mano lo que pasa a la composición al anular una orden: la confirmación de «Va a quedar en negativo» no se puede perder (el aviso volvería sin fin; DEC-STK-040).
 */
vi.mock("server-only", () => ({}));
const crudos = vi.hoisted(() => [] as unknown[]);
vi.mock("../../src/composicion/produccion-web", () => ({
  anularLaOrden: (_d: unknown, _c: unknown, crudo: unknown) => {
    crudos.push(crudo);
    return Promise.resolve({ ok: true, dato: {} });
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
});
