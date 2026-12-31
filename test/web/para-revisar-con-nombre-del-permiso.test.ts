import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";

/**
 * «Para revisar» sin permiso (DEC-PAN-138): al entrar dice cuál pedir antes de ofrecer sucursales, y al marcar con el permiso perdido con la pantalla abierta, también.
 */
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const mundo = vi.hoisted((): { rechazo: unknown; acciones: string[]; pidioSucursal: number } => ({
  rechazo: null,
  acciones: [],
  pidioSucursal: 0,
}));
vi.mock("../../src/composicion/para-revisar-web", () => ({
  paraRevisarParaLaPantalla: () => Promise.resolve(mundo.rechazo),
  marcarRevisadaDesdeLaPantalla: () => Promise.resolve(mundo.rechazo),
}));
vi.mock("../../apps/web/servidor/sucursal-elegida", () => ({
  sucursalDelPedido: () => {
    mundo.pidioSucursal += 1;
    return Promise.resolve({ ok: true, dato: { efectiva: "", elegibles: [] } });
  },
}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeEmpresas: () => ({
      permisosDelActor: () =>
        Promise.resolve({
          ok: true,
          valor: { acciones: mundo.acciones, modulos: { activos: [], enSoloLectura: [] } },
        }),
    }),
  },
}));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (trabajo: (contexto: unknown) => unknown) => trabajo({}),
}));
vi.mock("../../apps/web/servidor/sesion", () => ({ dependenciasDeSesion: {} }));

const servidor = () => import("../../apps/web/servidor/para-revisar");
const PEDIDO = {
  sucursalId: "s",
  id: "1",
  revisada: true,
  numeroVisto: 0,
  claveIdempotencia: "clave-de-prueba-0001",
};

describe("«Para revisar» nombra el permiso que falta", () => {
  beforeEach(() => {
    mundo.rechazo = { ok: false, error: errorDeCodigo("SIN_PERMISO") };
    mundo.acciones = [];
    mundo.pidioSucursal = 0;
  });

  it("al entrar, sin mirar la sucursal", async () => {
    const r = await (await servidor()).paraRevisarDeLaPagina({} as never, {});
    expect(r.ok ? null : r.error.clave).toBe("error.sin_permiso_con_nombre");
    expect(mundo.pidioSucursal).toBe(0);
  });

  it("al marcar; otro rechazo sale como llegó", async () => {
    mundo.acciones = ["para_revisar.ver"];
    const s = await servidor();
    expect((await s.marcarRevisada(PEDIDO)).error?.clave).toBe("error.sin_permiso_con_nombre");
    const otro = errorDeCodigo("FISCAL_VERSION_DESACTUALIZADA");
    mundo.rechazo = { ok: false, error: otro };
    expect((await s.marcarRevisada(PEDIDO)).error).toEqual(otro);
  });
});
