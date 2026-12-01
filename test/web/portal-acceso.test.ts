import { beforeEach, describe, expect, it, vi } from "vitest";
import { err, ok } from "../../src/primitivas/resultado/resultado";

/**
 * El botón «Guardar» del «Portal»: sale activo solo con `vidrieras.administrar_portal`, según `permisosDelActor` (el mismo cálculo que el guard). Previene: ofrecer el botón a quien el servidor va a
 * rechazar (un operador), con el módulo sin activar o sin leer los permisos («todo nace cerrado»). Es solo una ayuda: la acción vuelve a pasar por el guard.
 */
vi.mock("server-only", () => ({}));
const mundo = vi.hoisted((): { permisos: unknown; fallan: boolean } => ({
  permisos: null,
  fallan: false,
}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeEmpresas: () => ({
      permisosDelActor: () =>
        mundo.fallan
          ? Promise.reject(new Error("la base no responde"))
          : Promise.resolve(mundo.permisos),
    }),
  },
}));

const RUTA = "../../apps/web/servidor/ofertas-de-vidriera";
const oferta = async () => {
  const modulo = (await import(/* @vite-ignore */ RUTA)) as {
    ofertaDelPortal: (c: never) => Promise<{ guardar: boolean }>;
  };
  return modulo.ofertaDelPortal({ empresaId: "e-1" } as never);
};
const conPermisos = (acciones: string[], activos: string[] = ["vidriera"]) => {
  mundo.permisos = ok({ acciones, modulos: { activos, enSoloLectura: [] } });
};

beforeEach(() => {
  mundo.fallan = false;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("ofertaDelPortal", () => {
  it("gerente y administrador (vidrieras.administrar_portal): activo", async () => {
    conPermisos(["vidrieras.ver", "vidrieras.administrar_portal"]);
    expect(await oferta()).toEqual({ guardar: true });
  });

  it("solo con vidrieras.ver (un operador) o con el módulo sin activar: apagado", async () => {
    conPermisos(["vidrieras.ver"]);
    expect(await oferta()).toEqual({ guardar: false });
    conPermisos([], []);
    expect(await oferta()).toEqual({ guardar: false });
  });

  it("si no se pudieron leer los permisos (rechazo, excepción o nada): apagado", async () => {
    mundo.permisos = err("SIN_PERMISO");
    expect(await oferta()).toEqual({ guardar: false });
    mundo.permisos = null;
    expect(await oferta()).toEqual({ guardar: false });
    mundo.fallan = true;
    expect(await oferta()).toEqual({ guardar: false });
  });
});
