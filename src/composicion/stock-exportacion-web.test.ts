import { describe, expect, it, vi } from "vitest";
import { leerZipComoTextos } from "../adaptadores/xlsx/leer-zip-de-prueba";
import { texto } from "../capacidades/vocabulario/vocabulario";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import { crearEscritorDePlanilla } from "./escritor-de-planilla";
import {
  exportarLasExistencias,
  exportarLosMovimientos,
  hojaDeExistencias,
  hojaDeMovimientos,
  type DependenciasDeExportacionDeStock,
} from "./stock-exportacion-web";

/**
 * Las hojas de los archivos de stock (columnas, celdas, total y textos del catálogo) y lo que la web hace con los errores: nunca sale un archivo ante un rechazo, y los parámetros del
 * pedido son solo las dos fechas. Lo que se lee de la base se prueba en `test/integracion/stock-exportacion.test.ts`.
 */
const EXISTENCIAS = {
  moneda: "ARS",
  valorTotal: "1250.00",
  filas: [
    {
      deposito: "Salón",
      nombre: "=Queso",
      unidadId: "KILOGRAMO",
      existencia: "-1.5000",
      costoUnitario: null,
      valor: null,
      cantidadSinCosto: "0.0000",
    },
  ],
} as const;

const MOVIMIENTO = {
  movimientoId: "m1",
  numero: 1,
  fechaDeNegocio: "2026-11-09",
  hechoEn: new Date("2026-11-10T02:30:00Z"),
  depositoNombre: "Salón",
  clase: "SALIDA",
  motivo: "VENTA",
  detalle: null,
  nombre: "Queso",
  unidadId: "KILOGRAMO",
  cantidad: "-2.0000",
  registradoPor: "p1",
  anulado: true,
} as const;

const celdas = (hoja: ReturnType<typeof hojaDeExistencias>, fila: number) =>
  hoja.filas[fila]?.map((c) => (c === null ? null : c.valor));

describe("los archivos de stock", () => {
  it("existencias: una columna por encabezado, sin cero donde no hay costo y con la fila del total", () => {
    const hoja = hojaDeExistencias(EXISTENCIAS, "Casa central");
    expect(hoja.nombre).toBe(texto({}, "stock.pantalla.existencias"));
    expect(hoja.filas.every((f) => f.length === hoja.encabezados.length)).toBe(true);
    expect(celdas(hoja, 0)).toEqual([
      "Casa central",
      "Salón",
      "=Queso",
      "-1.5000",
      texto({}, "catalogo.unidad.kilogramo"),
      null,
      null,
      "0.0000",
      "ARS",
    ]);
    expect(celdas(hoja, 1)?.[hoja.encabezados.indexOf(texto({}, "stock.carga.valor"))]).toBe(
      "1250.00",
    );
  });

  it("movimientos: la fecha de negocio, la hora de Argentina, los rótulos aprobados y quién", () => {
    const hoja = hojaDeMovimientos(
      { desde: "2026-11-01", hasta: "2026-11-30", movimientos: [MOVIMIENTO as never] },
      "Casa central",
      new Map([["p1", "ana@ejemplo.com"]]),
    );
    expect(hoja.filas[0]?.length).toBe(hoja.encabezados.length);
    expect(celdas(hoja, 0)).toEqual([
      "2026-11-09",
      "09/11/2026 23:30",
      "Casa central",
      "Salón",
      texto({}, "stock.accion.salida"),
      texto({}, "ventas.venta.titulo"),
      "Queso",
      "-2.0000",
      texto({}, "catalogo.unidad.kilogramo"),
      texto({}, "exportacion_de_cuenta_corriente.si"),
      "ana@ejemplo.com",
      null,
    ]);
  });
});

const CONTEXTO = { ahora: new Date("2026-12-31T02:00:00Z") } as unknown as ContextoOperativo;
const dependencias = (casos: Record<string, unknown>): DependenciasDeExportacionDeStock =>
  ({
    casos: () => casos,
    consultasDeIdentidad: () => ({ personasParaMostrar: () => Promise.resolve(ok(new Map())) }),
    sucursales: () => Promise.resolve(new Map([["s1", "Casa central"]])),
    escritor: crearEscritorDePlanilla(),
    respuesta: { registrar: () => undefined },
  }) as unknown as DependenciasDeExportacionDeStock;

describe("la descarga de stock en la web", () => {
  it("existencias: un Excel con el nombre del catálogo y el día de Argentina", async () => {
    const caso = vi.fn(() => Promise.resolve(ok(EXISTENCIAS)));
    const r = await exportarLasExistencias(
      dependencias({ exportarExistenciasDeStock: caso }),
      CONTEXTO,
      "s1",
    );
    expect(caso).toHaveBeenCalledWith(CONTEXTO, { sucursalId: "s1" });
    if (!r.ok) throw new Error("se esperaba el archivo");
    expect(r.dato.nombre).toBe(`${texto({}, "stock.pantalla.existencias")}_2026-12-30.xlsx`);
    expect([...leerZipComoTextos(r.dato.contenido).keys()]).toContain("xl/workbook.xml");
  });

  it("movimientos: del pedido solo llegan las dos fechas; sin ellas no se llama al caso de uso", async () => {
    const caso = vi.fn(() =>
      Promise.resolve(ok({ desde: "2026-11-01", hasta: "2026-11-30", movimientos: [] })),
    );
    const d = dependencias({ exportarMovimientosDeStock: caso });
    const r = await exportarLosMovimientos(d, CONTEXTO, "s1", {
      desde: "2026-11-01",
      hasta: "2026-11-30",
      sucursalId: "otra",
    });
    expect(r.ok).toBe(true);
    expect(caso).toHaveBeenCalledWith(CONTEXTO, {
      sucursalId: "s1",
      desde: "2026-11-01",
      hasta: "2026-11-30",
    });
    caso.mockClear();
    expect((await exportarLosMovimientos(d, CONTEXTO, "s1", { desde: "2026-11-01" })).ok).toBe(
      false,
    );
    expect(caso).not.toHaveBeenCalled();
  });

  it("demasiadas filas: en movimientos dice que se acorte el período; en existencias, el genérico; nunca un archivo", async () => {
    const grande = () => Promise.resolve(err("EXPORTACION_DE_STOCK_DEMASIADO_GRANDE"));
    const d = dependencias({
      exportarMovimientosDeStock: grande,
      exportarExistenciasDeStock: grande,
    });
    const m = await exportarLosMovimientos(d, CONTEXTO, "s1", {
      desde: "2026-11-01",
      hasta: "2026-11-30",
    });
    const e = await exportarLasExistencias(d, CONTEXTO, "s1");
    expect(m.ok ? null : m.error.codigo).toBe("STOCK_EXPORTACION_DEMASIADO_GRANDE");
    expect(e.ok ? null : e.error.codigo).toBe("STOCK_ACCION_NO_PERMITIDA");
  });

  it.each([
    ["PERIODO_DE_EXPORTACION_AL_REVES", "La fecha «desde» es posterior a «hasta»."],
    ["PERIODO_DE_EXPORTACION_DEMASIADO_LARGO", "El período puede tener hasta 12 meses."],
  ])("%s sale con su texto y sin archivo", async (motivo, esperado) => {
    const d = dependencias({
      exportarMovimientosDeStock: () => Promise.resolve(err(motivo)),
    });
    const r = await exportarLosMovimientos(d, CONTEXTO, "s1", {
      desde: "2026-11-30",
      hasta: "2026-11-01",
    });
    expect(r.ok ? null : texto({}, r.error.clave)).toBe(esperado);
  });
});
