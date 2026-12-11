import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";

/**
 * La capa de servidor de la pantalla del importador (CVC-7c): del formulario solo sale el archivo (los bytes tal cual), la sucursal de trabajo la liga la página y viaja como argumento (nunca en el formulario), subir NO
 * confirma nada, y confirmar vuelve a leer la vista previa y confirma UN lote por punto de la sucursal con filas nuevas, cada uno por su cuenta: uno que falla no deshace los otros y lo dice. Un pedido sin archivo no llega a leerse.
 * Previene: confirmar lo que el navegador mande en vez de lo que dice el archivo, un lote a medias y un punto de otra sucursal que se confirma.
 */
vi.mock("server-only", () => ({}));
const mundo = vi.hoisted(
  (): {
    vista: unknown;
    lotes: Map<number, unknown>;
    pedidosDeVista: unknown[];
    pedidosDeLote: unknown[];
    revalidadas: string[];
  } => ({ vista: null, lotes: new Map(), pedidosDeVista: [], pedidosDeLote: [], revalidadas: [] }),
);
vi.mock("next/cache", () => ({ revalidatePath: (r: string) => mundo.revalidadas.push(r) }));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (f: (contexto: unknown) => unknown) => f({ empresaId: "contexto" }),
}));
vi.mock("../../apps/web/servidor/ventas-cargadas", () => ({ dependencias: {} }));
vi.mock("../../src/composicion/importacion-web", () => ({
  previsualizarElArchivoDeComprobantes: (_d: unknown, _c: unknown, pedido: unknown) => {
    mundo.pedidosDeVista.push(pedido);
    return Promise.resolve(mundo.vista);
  },
  confirmarUnLoteDelArchivoDeComprobantes: (
    _d: unknown,
    _c: unknown,
    pedido: { puntoDeVenta: number },
  ) => {
    mundo.pedidosDeLote.push(pedido);
    return Promise.resolve(mundo.lotes.get(pedido.puntoDeVenta));
  },
}));

const IMPORTACION = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const grupo = (puntoDeVenta: number, estado: string, nuevas: number) => ({
  puntoDeVenta,
  estado,
  nuevas,
  yaCargadas: 0,
  conProblemas: [],
  filasDelArchivo: nuevas,
  confirmado: null,
});
const formulario = (contenido = "a;b\r\n"): FormData => {
  const datos = new FormData();
  datos.set("archivo", new File([contenido], "reporte.csv", { type: "text/csv" }));
  datos.set("empresaId", "otra");
  datos.set("sha256", "a".repeat(64));
  return datos;
};
const cargar = () => import("../../apps/web/servidor/importacion-de-comprobantes");

beforeEach(() => {
  Object.assign(mundo, {
    vista: {
      ok: true,
      dato: {
        archivo: "LEIDO",
        importacionId: IMPORTACION,
        yaExistia: false,
        sucursalId: "s1",
        grupos: [
          grupo(3, "DE_LA_SUCURSAL", 2),
          grupo(4, "DE_LA_SUCURSAL", 0),
          grupo(5, "DE_OTRA_SUCURSAL", 0),
          grupo(6, "DE_LA_SUCURSAL", 1),
        ],
        conProblemasDelArchivo: [],
      },
    },
    lotes: new Map<number, unknown>([
      [
        3,
        {
          ok: true,
          dato: {
            archivo: "LEIDO",
            importacionId: IMPORTACION,
            puntoDeVenta: 3,
            nuevas: 2,
            yaCargadas: 1,
            yaEstaba: false,
          },
        },
      ],
      [6, { ok: false, error: errorDeCodigo("SIN_PERMISO") }],
    ]),
    pedidosDeVista: [],
    pedidosDeLote: [],
    revalidadas: [],
  });
});

describe("subir el reporte", () => {
  it("manda solo la sucursal ligada y los bytes del archivo (no la empresa ni el sha256 que traiga el formulario) y no confirma nada", async () => {
    const { subirElReporteDeLaPantalla } = await cargar();
    const r = await subirElReporteDeLaPantalla("s1", formulario());
    expect(r.error).toBeNull();
    expect(r.vista).toMatchObject({ archivo: "LEIDO", importacionId: IMPORTACION });
    expect(mundo.pedidosDeVista).toHaveLength(1);
    const pedido = mundo.pedidosDeVista[0] as { sucursalElegida: string; archivo: Uint8Array };
    expect(Object.keys(pedido).sort()).toEqual(["archivo", "sucursalElegida"]);
    expect(pedido.sucursalElegida).toBe("s1");
    expect(new TextDecoder().decode(pedido.archivo)).toBe("a;b\r\n");
    expect(mundo.pedidosDeLote).toEqual([]);
    expect(mundo.revalidadas).toEqual([]);
  });

  it("sin sucursal elegida manda la sucursal ausente (nunca «todas»); un archivo rechazado vuelve como rechazo; un rechazo del servidor, con su error", async () => {
    const { subirElReporteDeLaPantalla } = await cargar();
    await subirElReporteDeLaPantalla(null, formulario());
    expect(
      (mundo.pedidosDeVista[0] as { sucursalElegida: unknown }).sucursalElegida,
    ).toBeUndefined();
    mundo.vista = {
      ok: true,
      dato: { archivo: "RECHAZADO", error: { codigo: "ARCHIVO_DE_OTRO_CUIT" } },
    };
    expect(await subirElReporteDeLaPantalla("s1", formulario())).toEqual({
      error: null,
      vista: { archivo: "RECHAZADO", error: { codigo: "ARCHIVO_DE_OTRO_CUIT" } },
    });
    const error = errorDeCodigo("SIN_PERMISO");
    mundo.vista = { ok: false, error };
    expect(await subirElReporteDeLaPantalla("s1", formulario())).toEqual({ error, vista: null });
  });

  it("un formulario sin archivo no llega a leerse como bytes (la frontera lo rechaza)", async () => {
    const { subirElReporteDeLaPantalla } = await cargar();
    mundo.vista = { ok: false, error: errorDeCodigo("VENTA_SIN_EMISION_ACCION_NO_PERMITIDA") };
    const r = await subirElReporteDeLaPantalla("s1", new FormData());
    expect(r.vista).toBeNull();
    expect((mundo.pedidosDeVista[0] as { archivo: unknown }).archivo).toBeNull();
  });
});

describe("confirmar la importación", () => {
  it("confirma UN lote por punto de la sucursal con filas nuevas (no el de otra sucursal ni el que no tiene nada) y dice cuál falló; revalida la lista", async () => {
    const { confirmarLaImportacionDeLaPantalla } = await cargar();
    const r = await confirmarLaImportacionDeLaPantalla("s1", formulario());
    expect(mundo.pedidosDeLote.map((p) => (p as { puntoDeVenta: number }).puntoDeVenta)).toEqual([
      3, 6,
    ]);
    expect(r.error).toBeNull();
    expect(r.lotes).toEqual([
      { puntoDeVenta: 3, nuevas: 2, yaCargadas: 1, fallo: false },
      { puntoDeVenta: 6, nuevas: 0, yaCargadas: 0, fallo: true },
    ]);
    // Cada lote lleva la importación que dijo el servidor y los bytes del archivo, nunca algo que mande el navegador.
    for (const p of mundo.pedidosDeLote as {
      importacionId: string;
      archivo: Uint8Array;
      sucursalElegida: string;
    }[]) {
      expect(p.importacionId).toBe(IMPORTACION);
      expect(p.sucursalElegida).toBe("s1");
      expect(new TextDecoder().decode(p.archivo)).toBe("a;b\r\n");
    }
    expect(mundo.revalidadas).toEqual(["/ventas-cargadas"]);
  });

  it("un archivo rechazado o un error al leerlo no confirma ningún lote", async () => {
    const { confirmarLaImportacionDeLaPantalla } = await cargar();
    mundo.vista = { ok: true, dato: { archivo: "RECHAZADO", error: { codigo: "SIN_ENCABEZADO" } } };
    expect(await confirmarLaImportacionDeLaPantalla("s1", formulario())).toEqual({
      error: null,
      lotes: [],
    });
    const error = errorDeCodigo("SIN_PERMISO");
    mundo.vista = { ok: false, error };
    expect(await confirmarLaImportacionDeLaPantalla("s1", formulario())).toEqual({
      error,
      lotes: [],
    });
    expect(mundo.pedidosDeLote).toEqual([]);
  });

  it("confirmar otra vez devuelve lo ya confirmado de cada lote (yaEstaba) sin que la pantalla cuente doble", async () => {
    const { confirmarLaImportacionDeLaPantalla } = await cargar();
    mundo.lotes.set(6, {
      ok: true,
      dato: {
        archivo: "LEIDO",
        importacionId: IMPORTACION,
        puntoDeVenta: 6,
        nuevas: 1,
        yaCargadas: 0,
        yaEstaba: true,
      },
    });
    const una = await confirmarLaImportacionDeLaPantalla("s1", formulario());
    const otra = await confirmarLaImportacionDeLaPantalla("s1", formulario());
    expect(otra).toEqual(una);
    expect(una.lotes.every((l) => !l.fallo)).toBe(true);
  });
});
