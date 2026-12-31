import { describe, expect, it, vi } from "vitest";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";
import { texto } from "../../src/capacidades/vocabulario/vocabulario";
import type { ContextoOperativo } from "../../src/contexto/contexto";

/** Sin permiso, la política de cancelación dice cuál pedir, al abrirla y al guardar; sin sucursal, pide elegirla (DEC-PAN-138). Todo INVENTADO. */
const estado = vi.hoisted(() => ({ sucursal: "s" }));
vi.mock("server-only", () => ({}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeReservas: () => ({}),
    politicaDeCancelacion: () => ({}),
    consultasDeEmpresas: () => ({
      permisosDelActor: () =>
        Promise.resolve({
          ok: true,
          valor: { acciones: [], modulos: { activos: [], enSoloLectura: [] } },
        }),
    }),
  },
}));
const sinPermiso = () => Promise.resolve({ ok: false, error: errorDeCodigo("SIN_PERMISO") });
vi.mock("../../src/composicion/politica-de-cancelacion-web", () => ({
  verPolitica: sinPermiso,
  guardarPolitica: sinPermiso,
}));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (f: (c: ContextoOperativo) => unknown) => f({} as ContextoOperativo),
}));
vi.mock("../../apps/web/servidor/reservas", () => ({
  sucursalDeTrabajo: () => Promise.resolve({ ok: true, dato: estado.sucursal }),
}));
vi.mock("../../apps/web/servidor/sesion", () => ({ dependenciasDeSesion: { respuesta: {} } }));

const { verLaPolitica, guardarLaPolitica } =
  await import("../../apps/web/servidor/politica-de-cancelacion");

const leer = (r: Awaited<ReturnType<typeof verLaPolitica>>) =>
  r.ok ? "" : texto({}, r.error.clave, r.error.parametros);
const esperado = `No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «${texto({}, "roles.accion.estadias.configurar_cancelacion")}».`;

describe("los rechazos de la política de cancelación", () => {
  it("sin permiso nombra cuál, al abrir y al guardar", async () => {
    estado.sucursal = "s";
    expect(leer(await verLaPolitica())).toBe(esperado);
    expect(leer((await guardarLaPolitica({})) as never)).toBe(esperado);
  });

  it("sin sucursal pide elegirla, no «no está permitida»", async () => {
    estado.sucursal = "";
    const dicho = texto({}, errorDeCodigo("FISCAL_SUCURSAL_NO_ELEGIDA").clave);
    expect(leer(await verLaPolitica())).toBe(dicho);
    expect(leer((await guardarLaPolitica({})) as never)).toBe(dicho);
  });
});
