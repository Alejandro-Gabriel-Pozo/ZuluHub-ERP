import { describe, expect, it, vi } from "vitest";

/**
 * `servidor/movimientos-de-stock.ts` arma a mano la lista de campos que pasa a la composición: un campo del formulario que no esté en la lista se pierde EN SILENCIO (la carga saldría con la fecha de hoy y los
 * avisos volverían sin fin). Previene eso para la fecha y las confirmaciones de la carga a mano (DEC-STK-036 y DEC-STK-042) y las del control de negativo y lote vencido.
 */
vi.mock("server-only", () => ({}));
const crudos = vi.hoisted(() => [] as unknown[]);
const sinPermiso = vi.hoisted(() => ({ activo: false, pedidas: [] as unknown[] }));
const anulacion = vi.hoisted(() => ({ codigo: "SIN_PERMISO", destinos: [] as string[] }));
vi.mock("../../apps/web/servidor/permisos-de-la-persona", () => ({
  errorConElPermisoQueFalta: (_c: unknown, error: unknown, acciones: unknown) => {
    sinPermiso.pedidas.push(acciones);
    return Promise.resolve({ ...(error as object), nombrado: true });
  },
}));
vi.mock("../../src/composicion/movimientos-web", () => ({
  anularElMovimiento: () => Promise.resolve({ ok: false, error: { codigo: anulacion.codigo } }),
  transferirElStock: () => Promise.resolve({ ok: false, error: { codigo: "SIN_PERMISO" } }),
  ajustarElStock: () => Promise.resolve({ ok: false, error: { codigo: "SIN_PERMISO" } }),
  registrarElMovimiento: (_d: unknown, _c: unknown, _s: unknown, _e: unknown, crudo: unknown) => {
    crudos.push(crudo);
    return Promise.resolve(
      sinPermiso.activo ? { ok: false, error: { codigo: "SIN_PERMISO" } } : { ok: true, dato: {} },
    );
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
  aLaLista: (r: { ok: boolean; error?: unknown }, destino: string) => {
    if (r.ok) anulacion.destinos.push(destino);
    return Promise.resolve({ error: r.ok ? null : r.error });
  },
}));

import {
  ajustarElStockDeLaSucursal,
  anularElMovimientoDeLaSucursal,
  registrarEntradaOSalidaDeStock,
  transferirElStockDeLaSucursal,
} from "../../apps/web/servidor/movimientos-de-stock";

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

  it("sin permiso nombra el que falta (DEC-PAN-138): primero el de la acción y después «ajustar»", async () => {
    sinPermiso.activo = true;
    const r = await registrarEntradaOSalidaDeStock("clave", false, new FormData());
    expect(r).toEqual({ error: { codigo: "SIN_PERMISO", nombrado: true } });
    expect(sinPermiso.pedidas).toEqual([["stock.registrar_salida", "stock.ajustar"]]);
  });

  it("anular sin el permiso lo nombra", async () => {
    sinPermiso.pedidas.length = 0;
    expect(
      await anularElMovimientoDeLaSucursal("clave", "movimiento", "deposito", new FormData()),
    ).toEqual({ error: { codigo: "SIN_PERMISO", nombrado: true } });
    expect(sinPermiso.pedidas).toEqual([["stock.anular"]]);
  });

  it("transferir y ajustar sin el permiso lo nombran", async () => {
    sinPermiso.pedidas.length = 0;
    await transferirElStockDeLaSucursal("clave", new FormData());
    await ajustarElStockDeLaSucursal("clave", new FormData());
    expect(sinPermiso.pedidas).toEqual([["stock.transferir"], ["stock.ajustar"]]);
  });

  it("anular lo que otra persona ya anuló vuelve a la lista del depósito con «Los datos cambiaron»", async () => {
    anulacion.codigo = "FISCAL_VERSION_DESACTUALIZADA";
    anulacion.destinos.length = 0;
    expect(
      await anularElMovimientoDeLaSucursal("clave", "movimiento", "dep&x=1", new FormData()),
    ).toEqual({ error: null });
    expect(anulacion.destinos).toEqual(["/stock/movimientos?deposito=dep%26x%3D1&cambiaron=1"]);
  });
});
