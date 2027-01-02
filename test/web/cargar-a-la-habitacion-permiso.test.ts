import { describe, expect, it, vi } from "vitest";

/** «Cargar a la habitación» sin el permiso que hace falta: el rechazo dice CUÁL falta (DEC-PAN-138), también si se perdió con la pantalla abierta. */
vi.mock("server-only", () => ({}));
const estado = vi.hoisted(() => ({ acciones: [] as string[] }));
vi.mock("../../src/composicion/cargar-a-la-habitacion-web", () => ({
  venderLaVentaALaHabitacion: () =>
    Promise.resolve({ ok: false, error: { codigo: "SIN_PERMISO", clave: "motivo.sin_permiso" } }),
  cerrarLaMesaALaHabitacion: () => undefined,
  listarLasHabitacionesParaCargar: () => undefined,
}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeEmpresas: () => ({
      permisosDelActor: () =>
        Promise.resolve({
          ok: true,
          valor: { acciones: estado.acciones, modulos: { activos: [], enSoloLectura: [] } },
        }),
    }),
  },
}));
vi.mock("../../apps/web/servidor/sesion", () => ({ dependenciasDeSesion: {} }));
vi.mock("../../apps/web/servidor/sucursal-elegida", () => ({
  sucursalDelPedido: () => Promise.resolve({ ok: true, dato: { efectiva: "sucursal" } }),
}));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (hacer: (contexto: unknown) => unknown) => hacer({}),
}));

import { venderALaHabitacionDelMostrador } from "../../apps/web/servidor/cargar-a-la-habitacion";

describe("cargar a la habitación sin permiso", () => {
  it.each([
    [["estadias.cargar_consumo"], "Cambiar el importe al cargar a la habitación"],
    [["estadias.cambiar_importe_al_cargar"], "Cargar consumos a la habitación"],
  ])("con %j, nombra «%s»", async (acciones, falta) => {
    estado.acciones = acciones;
    const r = await venderALaHabitacionDelMostrador({});
    expect(r).toMatchObject({
      ok: false,
      error: { clave: "error.sin_permiso_con_nombre", parametros: { permiso: falta } },
    });
  });
});
