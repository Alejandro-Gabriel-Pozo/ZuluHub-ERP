import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";

/**
 * «Vincular» y «Desvincular» con el permiso perdido mientras la pantalla está abierta (CVC-3; DEC-PAN-138): el rechazo dice cuál permiso pedir, con su nombre del catálogo de roles; otro rechazo sale como llegó.
 */
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const mundo = vi.hoisted((): { rechazo: unknown; acciones: string[] } => ({
  rechazo: null,
  acciones: [],
}));
vi.mock("../../src/composicion/cobros-del-comprobante-web", () => ({
  leerLosCobrosParaVincular: () => Promise.resolve(mundo.rechazo),
  vincularCobrosDelComprobante: () => Promise.resolve(mundo.rechazo),
  desvincularCobroDeUnComprobante: () => Promise.resolve(mundo.rechazo),
}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeEmpresas: () => ({
      permisosDelActor: () =>
        Promise.resolve({
          ok: true,
          valor: {
            acciones: mundo.acciones,
            modulos: { activos: ["venta_sin_emision"], enSoloLectura: [] },
          },
        }),
    }),
  },
}));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (trabajo: (contexto: unknown) => unknown) => trabajo({}),
}));
vi.mock("../../apps/web/servidor/sesion", () => ({ dependenciasDeSesion: {} }));

const ID = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const servidor = () => import("../../apps/web/servidor/cobros-de-ventas-cargadas");

describe("el permiso que falta al vincular o desvincular", () => {
  beforeEach(() => {
    mundo.rechazo = { ok: false, error: errorDeCodigo("SIN_PERMISO") };
    mundo.acciones = ["ventas_cargadas.ver"];
  });

  it("vincular y desvincular nombran cada uno su permiso", async () => {
    const s = await servidor();
    const vincular = (await s.vincularLosCobrosDeLaPantalla(ID, [])).error;
    const desvincular = (await s.desvincularElCobroDeLaPantalla(ID, ID, "x")).error;
    for (const error of [vincular, desvincular]) {
      expect(error?.clave).toBe("error.sin_permiso_con_nombre");
    }
    expect(vincular?.parametros?.["permiso"]).not.toBe(desvincular?.parametros?.["permiso"]);
  });

  it("otro rechazo sale como llegó", async () => {
    const error = errorDeCodigo("VENTA_SIN_EMISION_ACCION_NO_PERMITIDA");
    mundo.rechazo = { ok: false, error };
    expect((await (await servidor()).vincularLosCobrosDeLaPantalla(ID, [])).error).toEqual(error);
  });
});
