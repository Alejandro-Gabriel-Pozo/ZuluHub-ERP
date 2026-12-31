import { describe, expect, it, vi } from "vitest";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";
import { texto } from "../../src/capacidades/vocabulario/vocabulario";
import type { ContextoOperativo } from "../../src/contexto/contexto";

/** Sin permiso, «facturar la seña» dice cuál pedir, al abrir la pantalla y al emitir (DEC-PAN-138). Todo INVENTADO. */
const acciones = vi.hoisted(() => ({ tiene: [] as string[] }));
vi.mock("server-only", () => ({}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    facturaDeEstadia: () => ({}),
    consultasDeEmpresas: () => ({
      permisosDelActor: () =>
        Promise.resolve({
          ok: true,
          valor: { acciones: acciones.tiene, modulos: { activos: [], enSoloLectura: [] } },
        }),
    }),
  },
}));
const sinPermiso = () => Promise.resolve({ ok: false, error: errorDeCodigo("SIN_PERMISO") });
vi.mock("../../src/composicion/factura-de-sena-web", () => ({
  verSenaAFacturar: sinPermiso,
  emitirDesdeSena: sinPermiso,
}));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (f: (c: ContextoOperativo) => unknown) => f({} as ContextoOperativo),
}));
vi.mock("../../apps/web/servidor/reservas", () => ({
  sucursalDeTrabajo: () => Promise.resolve({ ok: true, dato: "s" }),
}));
vi.mock("../../apps/web/servidor/facturacion", () => ({
  conIntentoInmediato: (_c: unknown, r: unknown) => r,
}));
vi.mock("../../apps/web/servidor/sesion", () => ({ dependenciasDeSesion: { respuesta: {} } }));

const { cargarLaSenaAFacturar, emitirLaFacturaDeLaSena } =
  await import("../../apps/web/servidor/factura-de-sena");

const esperado = `No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «${texto({}, "roles.accion.comprobantes.emitir")}».`;
const leer = (r: Awaited<ReturnType<typeof cargarLaSenaAFacturar>>) =>
  r.ok ? "" : texto({}, r.error.clave, r.error.parametros);

describe("facturar la seña sin permiso", () => {
  it("al abrir la pantalla y al emitir nombra «Emitir comprobantes»", async () => {
    acciones.tiene = [];
    expect(leer(await cargarLaSenaAFacturar({} as ContextoOperativo, {}))).toBe(esperado);
    expect(leer((await emitirLaFacturaDeLaSena({})) as never)).toBe(esperado);
  });
});
