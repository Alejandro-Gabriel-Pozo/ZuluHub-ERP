import { describe, expect, it, vi } from "vitest";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";
import { claveDelNombreDeLaAccion } from "../../src/capacidades/vocabulario/nombre-de-la-accion";
import { ok } from "../../src/primitivas/resultado/resultado";

/**
 * El Libro IVA y el gasto por rubro sin permiso dicen CUÁL falta, uno por uno, en la pantalla y en la descarga (DEC-PAN-138). Se prueba con la función real que nombra
 * (`errorConElPermisoQueFalta`): lo simulado son los permisos de la persona y el rechazo de la consulta.
 */
vi.mock("server-only", () => ({}));
const persona = vi.hoisted((): { acciones: readonly string[] } => ({ acciones: [] }));
const RECHAZO = { ok: false as const, error: errorDeCodigo("SIN_PERMISO") };
const TODAS = ["gastos.ver", "costos.ver", "compras.exportar"] as const;

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve({ get: () => "same-origin" }),
}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeEmpresas: () => ({
      permisosDelActor: () => Promise.resolve(ok({ acciones: persona.acciones })),
    }),
  },
}));
vi.mock("../../apps/web/servidor/sesion", () => ({
  dependenciasDeSesion: { respuesta: { registrar: () => undefined } },
}));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (hacer: (contexto: unknown) => Promise<unknown>) => hacer({}),
}));
vi.mock("../../apps/web/servidor/sucursal-elegida", () => ({
  sucursalesParaElegir: () => Promise.resolve({ ok: true, dato: [] }),
}));
vi.mock("../../src/composicion/libro-iva-web", () => ({
  cargarElLibroIva: () => Promise.resolve(RECHAZO),
  exportarElLibroIva: () => Promise.resolve(RECHAZO),
}));
vi.mock("../../src/composicion/gasto-por-rubro-web", () => ({
  cargarElGastoPorRubro: () => Promise.resolve(RECHAZO),
  exportarElGastoPorRubro: () => Promise.resolve(RECHAZO),
}));

const cargar = async () => ({
  ...(await import("../../apps/web/servidor/libro-iva")),
  ...(await import("../../apps/web/servidor/gasto-por-rubro")),
});
type Camino = keyof Awaited<ReturnType<typeof cargar>>;

describe("el permiso que falta en Compras", () => {
  it.each<[Camino, (typeof TODAS)[number]]>([
    ["cargarElLibroDeLaPantalla", "compras.exportar"],
    ["cargarElLibroDeLaPantalla", "costos.ver"],
    ["exportarElArchivoDelLibroIva", "compras.exportar"],
    ["exportarElArchivoDelLibroIva", "costos.ver"],
    ["cargarElGastoPorRubroDeLaPantalla", "gastos.ver"],
    ["cargarElGastoPorRubroDeLaPantalla", "costos.ver"],
    ["exportarElArchivoDelGastoPorRubro", "gastos.ver"],
    ["exportarElArchivoDelGastoPorRubro", "costos.ver"],
    ["exportarElArchivoDelGastoPorRubro", "compras.exportar"],
  ])("%s sin %s lo nombra", async (camino, falta) => {
    persona.acciones = TODAS.filter((a) => a !== falta);
    const funciones = await cargar();
    const llamar = funciones[camino] as (...a: unknown[]) => Promise<unknown>;
    const respuesta = camino.startsWith("cargar") ? await llamar({}, {}) : await llamar({});
    expect(respuesta).toMatchObject({
      ok: false,
      error: { clave: "error.sin_permiso_con_nombre" },
    });
    const { texto } = await import("../../src/capacidades/vocabulario/vocabulario");
    expect(respuesta).toMatchObject({
      error: { parametros: { permiso: texto({}, claveDelNombreDeLaAccion(falta) as never) } },
    });
  });
});
