import { describe, expect, it, vi } from "vitest";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../../src/contexto/contexto";

/**
 * «Configuración» sin el permiso (DEC-PAN-138): al entrar y al tocar con la pantalla abierta, el rechazo dice cuál pedir, con su nombre del catálogo de roles.
 * Previene: que la recarga de la pantalla tape con un genérico lo que la acción nombró.
 */
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("../../src/composicion/configuracion-web", () => {
  const rechazo = () => Promise.resolve({ ok: false, error: errorDeCodigo("SIN_PERMISO") });
  return { verLaConfiguracion: rechazo, cambiarUnaFuncion: rechazo };
});
const empresa = vi.hoisted(() => ({
  activos: ["reservas"] as string[],
  funcionesEncendidas: ["cobro_de_senas"] as string[],
}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    configuracionDeLaEmpresa: () => ({}),
    consultasDeEmpresas: () => ({
      permisosDelActor: () =>
        Promise.resolve({
          ok: true,
          valor: {
            acciones: [],
            modulos: { activos: empresa.activos, enSoloLectura: [] },
            funcionesEncendidas: empresa.funcionesEncendidas,
          },
        }),
    }),
  },
}));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (trabajo: (contexto: unknown) => unknown) => trabajo({}),
}));
vi.mock("../../apps/web/servidor/sesion", () => ({ dependenciasDeSesion: {} }));

describe("el permiso que falta en «Configuración»", () => {
  it("al entrar y al cambiar se lo nombra", async () => {
    const s = await import("../../apps/web/servidor/configuracion");
    const alEntrar = await s.cargarLaConfiguracion({} as ContextoOperativo);
    const alCambiar = await s.cambiarLaFuncion({ clave: "cobro_de_senas" });
    for (const r of [alEntrar, alCambiar]) {
      expect(r).toMatchObject({
        ok: false,
        error: {
          clave: "error.sin_permiso_con_nombre",
          parametros: { permiso: "Encender o apagar el cobro de señas" },
        },
      });
    }
  });

  it("al cambiar el arqueo ciego se nombra SU permiso, no el de las señas", async () => {
    const s = await import("../../apps/web/servidor/configuracion");
    expect(await s.cambiarLaFuncion({ clave: "conteo_ciego" })).toMatchObject({
      ok: false,
      error: { parametros: { permiso: "Configurar la caja" } },
    });
  });

  it("al entrar nombra los de las opciones que la empresa puede usar: los dos, o solo el de la caja si el plan no incluye las señas", async () => {
    const s = await import("../../apps/web/servidor/configuracion");
    empresa.activos = ["reservas", "caja"];
    expect(await s.cargarLaConfiguracion({} as ContextoOperativo)).toMatchObject({
      error: {
        clave: "error.sin_permiso_con_varios_nombres",
        parametros: { permisos: "«Encender o apagar el cobro de señas», «Configurar la caja»" },
      },
    });
    empresa.funcionesEncendidas = [];
    expect(await s.cargarLaConfiguracion({} as ContextoOperativo)).toMatchObject({
      error: {
        clave: "error.sin_permiso_con_nombre",
        parametros: { permiso: "Configurar la caja" },
      },
    });
  });
});
