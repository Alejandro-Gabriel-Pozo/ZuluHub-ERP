import { describe, expect, it, vi } from "vitest";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";

/**
 * El rechazo por permiso del Libro IVA (pantalla y Excel) y del PDF de un presupuesto pide que se nombre cuál falta (DEC-PAN-138), con las acciones que exige cada consulta. El nombre lo arma
 * `errorConElPermisoQueFalta` (probado aparte); acá se ve que cada camino se lo pide. El del comprobante está en `servidor-modelo-de-impresion.test.ts`.
 */
vi.mock("server-only", () => ({}));
const pedido = vi.hoisted((): { acciones: readonly (readonly string[])[] } => ({ acciones: [] }));
const RECHAZO = { ok: false as const, error: errorDeCodigo("SIN_PERMISO") };

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve({ get: () => "same-origin" }),
}));
vi.mock("../../apps/web/servidor/composicion", () => ({ web: {} }));
vi.mock("../../apps/web/servidor/sesion", () => ({
  dependenciasDeSesion: { respuesta: { registrar: () => undefined } },
}));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (hacer: (contexto: unknown) => Promise<unknown>) => hacer({}),
}));
vi.mock("../../apps/web/servidor/permisos-de-la-persona", () => ({
  errorConElPermisoQueFalta: (_c: unknown, error: unknown, acciones: readonly string[]) => {
    pedido.acciones = [...pedido.acciones, acciones];
    return Promise.resolve(error);
  },
  diciendoElPermiso: (_c: unknown, respuesta: unknown, accion: string) => {
    pedido.acciones = [...pedido.acciones, [accion]];
    return Promise.resolve(respuesta);
  },
}));
vi.mock("../../src/composicion/libro-iva-web", () => ({
  cargarElLibroIva: () => Promise.resolve(RECHAZO),
  exportarElLibroIva: () => Promise.resolve(RECHAZO),
}));
vi.mock("../../src/composicion/presupuestos-web", () => ({
  obtenerElPdfDePresupuesto: () => Promise.resolve(RECHAZO),
}));

describe("el permiso que falta se nombra", () => {
  it("en el Libro IVA, en la pantalla y en la descarga, y en el PDF de un presupuesto", async () => {
    const libro = await import("../../apps/web/servidor/libro-iva");
    const presupuesto = await import("../../apps/web/servidor/pdf-de-presupuesto");
    const contexto = {} as Parameters<typeof libro.cargarElLibroDeLaPantalla>[0];
    await libro.cargarElLibroDeLaPantalla(contexto, {});
    await libro.exportarElArchivoDelLibroIva({});
    await presupuesto.pdfDelPresupuesto(contexto, "id");
    expect(pedido.acciones).toEqual([
      ["compras.exportar", "costos.ver"],
      ["compras.exportar", "costos.ver"],
      ["presupuestos.ver"],
    ]);
  });
});
