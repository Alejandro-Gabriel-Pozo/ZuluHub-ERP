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
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    configuracionDeLaEmpresa: () => ({}),
    consultasDeEmpresas: () => ({
      permisosDelActor: () =>
        Promise.resolve({
          ok: true,
          valor: { acciones: [], modulos: { activos: ["reservas"], enSoloLectura: [] } },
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
});
