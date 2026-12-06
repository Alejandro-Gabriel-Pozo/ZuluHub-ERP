import { beforeEach, describe, expect, it, vi } from "vitest";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * Varias sucursales y ninguna elegida en el dispositivo (PR-CAJ-2, F-05): las pantallas de caja dicen qué falta con el texto que ya usa la pantalla de elegir sucursal («Elegí una sucursal»), no con
 * «Esta acción no está permitida». Nunca se asume «todas»: sin sucursal elegida no se lee ni se escribe nada. Previene: una pantalla que no dice qué hacer y la sucursal «de más» que el navegador
 * pudiera mandar (la sucursal la fija el servidor).
 */
vi.mock("server-only", () => ({}));
const mundo = vi.hoisted((): { efectiva: string; leidas: string[] } => ({
  efectiva: "",
  leidas: [],
}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: { casosDeUsoDeCaja: {}, consultasDeCaja: {} },
}));
vi.mock("../../apps/web/servidor/sesion", () => ({
  dependenciasDeSesion: { respuesta: { registrar: () => undefined } },
}));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({ conLaEmpresa: () => undefined }));
vi.mock("../../apps/web/servidor/sucursal-elegida", () => ({
  sucursalDelPedido: () => Promise.resolve({ ok: true, dato: { efectiva: mundo.efectiva } }),
}));
vi.mock("../../src/composicion/cajas-web", () => ({
  listarLasCajas: (_d: unknown, _c: unknown, sucursal: string) => {
    mundo.leidas.push(sucursal);
    return Promise.resolve({ ok: true, dato: { cajas: [] } });
  },
  agregarLaCaja: () => Promise.resolve({ ok: true, dato: {} }),
  desactivarLaCaja: () => Promise.resolve({ ok: true, dato: {} }),
  editarLaCaja: () => Promise.resolve({ ok: true, dato: {} }),
  reactivarLaCaja: () => Promise.resolve({ ok: true, dato: {} }),
}));

const RUTA = "../../apps/web/servidor/cajas";
const cargar = async () =>
  (await import(/* @vite-ignore */ RUTA)) as {
    laSucursal: (
      c: never,
    ) => Promise<{ ok: boolean; dato?: string; error?: { codigo: string; clave: string } }>;
    cargarLasCajas: (
      c: never,
    ) => Promise<{ ok: boolean; error?: { codigo: string; clave: string } }>;
  };

beforeEach(() => {
  mundo.efectiva = "";
  mundo.leidas = [];
});

describe("sucursal sin elegir en las pantallas de caja", () => {
  it("sin sucursal elegida dice «Elegí una sucursal» (no el genérico) y no lee nada", async () => {
    const { laSucursal, cargarLasCajas } = await cargar();
    const r = await laSucursal({} as never);
    expect(r.ok).toBe(false);
    expect(r.error?.codigo).toBe("CAJA_SUCURSAL_SIN_ELEGIR");
    expect(r.error?.clave).toBe("sucursal.elegir");
    expect(CATALOGO_DE_TEXTOS["sucursal.elegir"].porDefecto).toBe("Elegí una sucursal");
    const lista = await cargarLasCajas({} as never);
    expect(lista.ok).toBe(false);
    expect(lista.error?.codigo).toBe("CAJA_SUCURSAL_SIN_ELEGIR");
    expect(mundo.leidas).toEqual([]);
  });

  it("con una sucursal elegida usa esa y nada más", async () => {
    mundo.efectiva = "suc-1";
    const { laSucursal, cargarLasCajas } = await cargar();
    expect(await laSucursal({} as never)).toEqual({ ok: true, dato: "suc-1" });
    await cargarLasCajas({} as never);
    expect(mundo.leidas).toEqual(["suc-1"]);
  });
});
