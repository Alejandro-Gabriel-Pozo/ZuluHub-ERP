import { beforeEach, describe, expect, it, vi } from "vitest";
import { err, ok } from "../../src/primitivas/resultado/resultado";

/**
 * «Desactivar» y «Reactivar» de la ficha de un producto: salen activos solo si `permisosDelActor` (el mismo cálculo que el guard) incluye `productos.desactivar` (con el producto activo) o
 * `productos.reactivar` (con el producto desactivado). Previene: ofrecer el botón a quien el servidor va a rechazar, o si no se pudieron leer los permisos («todo nace cerrado»). Es solo la
 * ayuda de DEC-0346: el caso de uso vuelve a pasar por el guard.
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

// Se carga por una ruta en una variable: la prueba de tipos de `test/` no sigue la importación y no arrastra los componentes del navegador (igual que las otras pruebas de acceso)
const RUTA = "../../apps/web/servidor/ofertas-de-catalogo";
const puedeCambiar = async (activoHoy: boolean): Promise<boolean> => {
  const modulo = (await import(/* @vite-ignore */ RUTA)) as {
    puedeCambiarElEstadoDelProducto: (c: never, activoHoy: boolean) => Promise<boolean>;
  };
  return modulo.puedeCambiarElEstadoDelProducto({ empresaId: "e-1" } as never, activoHoy);
};

const conPermisos = (acciones: string[], activos: string[] = ["catalogo"]) => {
  mundo.permisos = ok({ acciones, modulos: { activos, enSoloLectura: [] } });
};

beforeEach(() => {
  mundo.fallan = false;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("puedeCambiarElEstadoDelProducto", () => {
  it("activo hoy: con productos.desactivar sí; sin ella (aunque tenga reactivar), no", async () => {
    conPermisos(["productos.ver", "productos.desactivar"]);
    expect(await puedeCambiar(true)).toBe(true);
    conPermisos(["productos.ver", "productos.reactivar"]);
    expect(await puedeCambiar(true)).toBe(false);
  });

  it("desactivado hoy: con productos.reactivar sí; sin ella (aunque tenga desactivar), no", async () => {
    conPermisos(["productos.ver", "productos.reactivar"]);
    expect(await puedeCambiar(false)).toBe(true);
    conPermisos(["productos.ver", "productos.desactivar"]);
    expect(await puedeCambiar(false)).toBe(false);
  });

  it("solo con productos.ver (un operador): no", async () => {
    conPermisos(["productos.ver"]);
    expect(await puedeCambiar(true)).toBe(false);
    expect(await puedeCambiar(false)).toBe(false);
  });

  it("con el módulo sin activar (la acción no figura): no", async () => {
    mundo.permisos = ok({ acciones: [], modulos: { activos: [], enSoloLectura: [] } });
    expect(await puedeCambiar(true)).toBe(false);
  });

  it("si no se pudieron leer los permisos (error o falla): no", async () => {
    mundo.permisos = err("SIN_PERMISO");
    expect(await puedeCambiar(true)).toBe(false);
    mundo.fallan = true;
    expect(await puedeCambiar(false)).toBe(false);
  });
});
