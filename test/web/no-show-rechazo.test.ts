import { describe, expect, it, vi } from "vitest";
import { errorDeCodigo, type Respuesta } from "../../src/capacidades/experiencia/respuesta";
import { texto } from "../../src/capacidades/vocabulario/vocabulario";

/**
 * «No se presentó» el mismo día de la entrada sin el permiso de antes de hora (DEC-RES-140): el rechazo dice qué permiso pedir, no solo que no se puede.
 */
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const mundo = vi.hoisted(() => ({ tiene: [] as string[] }));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeEmpresas: () => ({
      permisosDelActor: () =>
        Promise.resolve({
          ok: true,
          valor: { acciones: mundo.tiene, modulos: { activos: [], enSoloLectura: [] } },
        }),
    }),
  },
}));
vi.mock("../../apps/web/servidor/sesion", () => ({ dependenciasDeSesion: {} }));
vi.mock("../../apps/web/servidor/reservas", () => ({
  dependencias: {},
  sucursalDeTrabajo: () => Promise.resolve({ ok: true, dato: "s" }),
  // Cada prueba usa su contexto: la lectura de permisos se guarda por pedido.
  enLaSucursal: async (hacer: (c: object, s: string) => Promise<Respuesta<unknown>>) => {
    const r = await hacer({}, "s");
    return { error: r.ok ? null : r.error };
  },
}));
vi.mock("../../src/composicion/reserva-web", () => ({
  marcarQueNoSePresento: () => Promise.resolve({ ok: false, error: errorDeCodigo("SIN_PERMISO") }),
}));

const { marcarElNoShowDeLaEstadia } = await import("../../apps/web/servidor/reserva-de-reservas");

const leido = async (): Promise<string> => {
  const { error } = await marcarElNoShowDeLaEstadia("e");
  return texto({}, error?.clave as Parameters<typeof texto>[1], error?.parametros);
};

describe("el rechazo de «No se presentó»", () => {
  it("nombra el permiso de antes de hora a quien tiene el común, y el común a quien no lo tiene", async () => {
    mundo.tiene = ["estadias.marcar_no_show"];
    expect(await leido()).toContain(
      `«${texto({}, "roles.accion.estadias.marcar_no_show_anticipado")}»`,
    );
    mundo.tiene = [];
    expect(await leido()).toContain(`«${texto({}, "roles.accion.estadias.marcar_no_show")}»`);
  });
});
