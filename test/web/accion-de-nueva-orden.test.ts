import { describe, expect, it, vi } from "vitest";

/**
 * `servidor/produccion.ts` arma a mano lo que pasa a la composición al abrir una orden: un campo del formulario que falte en la lista se pierde EN SILENCIO (vencimiento, «¿Cuánto queda?», «No sé» y la confirmación).
 */
vi.mock("server-only", () => ({}));
const crudos = vi.hoisted(() => [] as unknown[]);
vi.mock("../../src/composicion/nueva-orden-web", () => ({
  abrirLaOrden: (_d: unknown, _c: unknown, _s: unknown, crudo: unknown) => {
    crudos.push(crudo);
    return Promise.resolve({ ok: true, dato: { ordenId: "orden" } });
  },
  cargarLaNuevaOrden: () => undefined,
}));
vi.mock("../../apps/web/servidor/composicion", () => ({ web: {} }));
vi.mock("../../apps/web/servidor/sesion", () => ({ dependenciasDeSesion: {} }));
vi.mock("../../apps/web/servidor/formularios-de-caja", () => ({
  textoDe: (datos: FormData, nombre: string) => {
    const valor = datos.get(nombre);
    return typeof valor === "string" ? valor : "";
  },
}));
vi.mock("../../apps/web/servidor/sucursal-elegida", () => ({
  sucursalDelPedido: () => Promise.resolve({ ok: true, dato: { efectiva: "sucursal" } }),
}));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (hacer: (contexto: unknown) => unknown) => hacer({}),
}));
vi.mock("next/navigation", () => ({ redirect: () => undefined }));

import { abrirLaOrdenDelFormulario } from "../../apps/web/servidor/produccion";

describe("la acción de abrir una orden", () => {
  it("pasa todo lo que escribe el formulario: vencimiento, lo que queda, «No sé» y la confirmación", async () => {
    const campos = {
      productoId: "producto",
      cantidad: "3",
      vence: "2099-03-01",
      cuantoQueda: "1",
      noSe: "1",
      confirmar: "1",
    };
    const datos = new FormData();
    for (const [nombre, valor] of Object.entries(campos)) datos.set(nombre, valor);
    await abrirLaOrdenDelFormulario("clave", datos);
    expect(crudos).toEqual([{ clave: "clave", ...campos }]);
  });
});
