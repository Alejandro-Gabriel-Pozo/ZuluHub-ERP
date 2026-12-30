import { describe, expect, it, vi } from "vitest";

/**
 * `servidor/movimientos-de-stock.ts` arma a mano la lista de campos que pasa a la composición: un campo del formulario que no esté en la lista se pierde EN SILENCIO (la carga saldría con la fecha de hoy y los
 * avisos volverían sin fin). Previene eso para la fecha y las confirmaciones de la carga a mano (DEC-STK-036 y DEC-STK-042) y las del control de negativo y lote vencido.
 */
vi.mock("server-only", () => ({}));
const crudos = vi.hoisted(() => [] as unknown[]);
vi.mock("../../src/composicion/movimientos-web", () => ({
  registrarElMovimiento: (_d: unknown, _c: unknown, _s: unknown, _e: unknown, crudo: unknown) => {
    crudos.push(crudo);
    return Promise.resolve({ ok: true, dato: {} });
  },
}));
vi.mock("../../apps/web/servidor/composicion", () => ({ web: {} }));
vi.mock("../../apps/web/servidor/sesion", () => ({ dependenciasDeSesion: {} }));
vi.mock("../../apps/web/servidor/stock", () => ({
  laSucursalDeStock: () => Promise.resolve({ ok: true, dato: "sucursal" }),
}));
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

import { registrarEntradaOSalidaDeStock } from "../../apps/web/servidor/movimientos-de-stock";

describe("la acción de entrada y salida de stock a mano", () => {
  it("pasa la fecha y todas las confirmaciones que escribe el formulario", async () => {
    const campos = {
      fecha: "2026-11-18",
      confirmar: "1",
      confirmarVencido: "1",
      confirmarFecha: "1",
      confirmarParecida: "1",
    };
    const datos = new FormData();
    for (const [nombre, valor] of Object.entries(campos)) datos.set(nombre, valor);
    await registrarEntradaOSalidaDeStock("clave", true, datos);
    expect(crudos).toEqual([expect.objectContaining({ clave: "clave", ...campos })]);
  });
});
