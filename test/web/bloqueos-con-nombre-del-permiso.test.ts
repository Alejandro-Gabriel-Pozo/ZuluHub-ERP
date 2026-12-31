import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";

/**
 * Entrar a «Bloqueos», bloquear, levantar o cambiar de habitación sin el permiso: el rechazo dice cuál pedir, con su nombre del catálogo de roles (DEC-PAN-138); otro rechazo sale como llegó.
 */
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const mundo = vi.hoisted((): { rechazo: unknown; acciones: string[] } => ({
  rechazo: null,
  acciones: [],
}));
vi.mock("../../src/composicion/bloqueos-web", () => ({
  verLosBloqueos: () => Promise.resolve(mundo.rechazo),
  bloquearLaHabitacion: () => Promise.resolve(mundo.rechazo),
  levantarElBloqueo: () => Promise.resolve(mundo.rechazo),
  cambiarDeHabitacion: () => Promise.resolve(mundo.rechazo),
}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeEmpresas: () => ({
      permisosDelActor: () =>
        Promise.resolve({
          ok: true,
          valor: {
            acciones: mundo.acciones,
            modulos: { activos: ["reservas"], enSoloLectura: [] },
          },
        }),
    }),
  },
}));
vi.mock("../../apps/web/servidor/reservas", () => ({
  dependencias: {},
  campos: () => ({}),
  sucursalDeTrabajo: () => Promise.resolve({ ok: true, dato: "s" }),
  enLaSucursal: async (
    hacer: (c: unknown, s: string) => Promise<{ ok: boolean; error?: unknown }>,
  ) => {
    const r = await hacer({}, "s");
    return { error: r.ok ? null : r.error };
  },
}));
vi.mock("../../apps/web/servidor/sesion", () => ({ dependenciasDeSesion: {} }));

const servidor = () => import("../../apps/web/servidor/bloqueos-de-reservas");
const NOMBRADO = "error.sin_permiso_con_nombre";

describe("el permiso que falta en «Bloqueos»", () => {
  beforeEach(() => {
    mundo.rechazo = { ok: false, error: errorDeCodigo("SIN_PERMISO") };
    mundo.acciones = [];
  });

  it("entrar, bloquear, levantar y cambiar de habitación lo nombran", async () => {
    const s = await servidor();
    const entrar = await s.cargarLosBloqueos({} as never);
    const errores = [
      entrar.ok ? null : entrar.error,
      (await s.bloquearLaHabitacionDeReservas("c", new FormData())).error,
      (await s.levantarElBloqueoDeReservas("b")).error,
      (await s.cambiarDeHabitacionDeReservas("e", 1, new FormData())).error,
    ];
    for (const error of errores) expect(error?.clave).toBe(NOMBRADO);
    expect(new Set(errores.map((e) => e?.parametros?.["permiso"])).size).toBe(4);
  });

  it("otro rechazo sale como llegó", async () => {
    const error = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");
    mundo.rechazo = { ok: false, error };
    const r = await (await servidor()).cargarLosBloqueos({} as never);
    expect(r.ok ? null : r.error).toEqual(error);
  });
});
