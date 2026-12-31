import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { err, ok } from "../../src/primitivas/resultado/resultado";

/**
 * Lo que se ofrece en «Comprobantes de venta cargados» (CVC-3a-2) sale de lo que el servidor deja hacer hoy (`permisosDelActor`, el mismo cálculo que el guard): mirar con `ventas_cargadas.ver` (los tres roles),
 * administrar los puntos con `ventas_cargadas.administrar_puntos_de_venta` y los conceptos con `ventas_cargadas.administrar_conceptos` (gerente y administrador), cada oferta con SU acción; sin permisos leídos
 * (rechazo o excepción) todo apagado (ante la duda el sistema cierra). Es una ayuda: apagar no autoriza ni deniega, cada acción vuelve al guard dentro de su transacción.
 */
vi.mock("server-only", () => ({}));

const mundo = vi.hoisted((): { respuesta: unknown; falla: boolean } => ({
  respuesta: null,
  falla: false,
}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeEmpresas: () => ({
      permisosDelActor: () =>
        mundo.falla
          ? Promise.reject(new Error("la base no responde"))
          : Promise.resolve(mundo.respuesta),
    }),
  },
}));

const RUTA = "../../apps/web/servidor/ofertas-de-venta_sin_emision";
const cargar = (
  ruta: string,
): Promise<{ ofertasDeVentasCargadas: (contexto: unknown) => Promise<Record<string, boolean>> }> =>
  import(/* @vite-ignore */ ruta);

const permisos = (acciones: string[]) => {
  mundo.respuesta = ok({
    acciones,
    modulos: { activos: ["venta_sin_emision"], enSoloLectura: [] },
  });
};
const ofertas = async () =>
  (await cargar(RUTA)).ofertasDeVentasCargadas({ empresaId: "empresa-1" });

let registro: MockInstance<typeof console.error>;
beforeEach(() => {
  registro = vi.spyOn(console, "error").mockImplementation(() => undefined);
  mundo.falla = false;
});
afterEach(() => {
  registro.mockRestore();
});

describe("ofertasDeVentasCargadas", () => {
  it("el operador mira y no administra nada", async () => {
    permisos(["ventas_cargadas.ver"]);
    expect(await ofertas()).toEqual({
      ver: true,
      cargar: false,
      anular: false,
      importar: false,
      exportar: false,
      corregir: false,
      vincularCobros: false,
      administrarPuntos: false,
      administrarConceptos: false,
    });
  });

  it("cargar un comprobante sale con SU acción, aunque no pueda administrar nada", async () => {
    permisos(["ventas_cargadas.ver", "ventas_cargadas.cargar"]);
    expect(await ofertas()).toEqual({
      ver: true,
      cargar: true,
      anular: false,
      importar: false,
      exportar: false,
      corregir: false,
      vincularCobros: false,
      administrarPuntos: false,
      administrarConceptos: false,
    });
  });

  it("anular sale con SU acción (gerente y administrador), aparte de mirar y de cargar", async () => {
    permisos(["ventas_cargadas.ver", "ventas_cargadas.anular"]);
    expect(await ofertas()).toEqual({
      ver: true,
      cargar: false,
      anular: true,
      importar: false,
      exportar: false,
      corregir: false,
      vincularCobros: false,
      administrarPuntos: false,
      administrarConceptos: false,
    });
  });

  it("vincular cobros sale con SU acción (los tres roles), sin arrastrar corregir", async () => {
    permisos(["ventas_cargadas.ver", "ventas_cargadas.vincular_cobros"]);
    const o = await ofertas();
    expect([o.vincularCobros, o.corregir, o.cargar]).toEqual([true, false, false]);
  });
  it("corregir sale con SU acción (gerente y administrador), aparte de anular", async () => {
    permisos(["ventas_cargadas.ver", "ventas_cargadas.corregir"]);
    expect(await ofertas()).toEqual({
      ver: true,
      cargar: false,
      anular: false,
      importar: false,
      exportar: false,
      corregir: true,
      vincularCobros: false,
      administrarPuntos: false,
      administrarConceptos: false,
    });
  });

  it("importar desde ARCA sale con SU acción (gerente y administrador), aparte de mirar y de cargar", async () => {
    permisos(["ventas_cargadas.ver", "ventas_cargadas.importar"]);
    expect(await ofertas()).toEqual({
      ver: true,
      cargar: false,
      anular: false,
      importar: true,
      exportar: false,
      corregir: false,
      vincularCobros: false,
      administrarPuntos: false,
      administrarConceptos: false,
    });
  });

  it("exportar sale con SU acción (gerente y administrador), aparte de mirar y de importar", async () => {
    permisos(["ventas_cargadas.ver", "ventas_cargadas.exportar"]);
    expect(await ofertas()).toEqual({
      ver: true,
      cargar: false,
      anular: false,
      importar: false,
      exportar: true,
      corregir: false,
      vincularCobros: false,
      administrarPuntos: false,
      administrarConceptos: false,
    });
  });

  it("cada oferta de administrar sale con SU acción", async () => {
    permisos(["ventas_cargadas.ver", "ventas_cargadas.administrar_puntos_de_venta"]);
    expect(await ofertas()).toEqual({
      ver: true,
      cargar: false,
      anular: false,
      importar: false,
      exportar: false,
      corregir: false,
      vincularCobros: false,
      administrarPuntos: true,
      administrarConceptos: false,
    });
    permisos(["ventas_cargadas.ver", "ventas_cargadas.administrar_conceptos"]);
    expect(await ofertas()).toEqual({
      ver: true,
      cargar: false,
      anular: false,
      importar: false,
      exportar: false,
      corregir: false,
      vincularCobros: false,
      administrarPuntos: false,
      administrarConceptos: true,
    });
  });

  it("administrar sin mirar no abre nada por su cuenta: `ver` es la suya", async () => {
    permisos(["ventas_cargadas.administrar_conceptos"]);
    expect(await ofertas()).toEqual({
      ver: false,
      cargar: false,
      anular: false,
      importar: false,
      exportar: false,
      corregir: false,
      vincularCobros: false,
      administrarPuntos: false,
      administrarConceptos: true,
    });
  });

  it("con el módulo en desarrollo o no activo la lista no trae sus acciones: todo apagado", async () => {
    permisos([]);
    expect(await ofertas()).toEqual({
      ver: false,
      cargar: false,
      anular: false,
      importar: false,
      exportar: false,
      corregir: false,
      vincularCobros: false,
      administrarPuntos: false,
      administrarConceptos: false,
    });
  });

  it("sin permisos leídos (rechazo o excepción) todo apagado, y la excepción queda en el registro sin su texto", async () => {
    mundo.respuesta = err("SIN_PERMISO");
    expect(await ofertas()).toEqual({
      ver: false,
      cargar: false,
      anular: false,
      importar: false,
      exportar: false,
      corregir: false,
      vincularCobros: false,
      administrarPuntos: false,
      administrarConceptos: false,
    });
    mundo.falla = true;
    expect(await ofertas()).toEqual({
      ver: false,
      cargar: false,
      anular: false,
      importar: false,
      exportar: false,
      corregir: false,
      vincularCobros: false,
      administrarPuntos: false,
      administrarConceptos: false,
    });
    expect(registro).toHaveBeenCalled();
    expect(JSON.stringify(registro.mock.calls)).not.toContain("la base no responde");
  });
});
