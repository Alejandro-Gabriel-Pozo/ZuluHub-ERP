import { describe, expect, it } from "vitest";
import { armarElRastro, type HechoLeido } from "./rastro-de-la-factura";

const DIA = (d: number): Date => new Date(Date.UTC(2026, 11, d, 12, 0, 0));
const HECHOS: readonly HechoLeido[] = [
  { tipo: "FACTURA_CARGADA", cuando: DIA(1), persona: "p-0" },
  { tipo: "PEDIDO_DE_PAGO", cuando: DIA(10), persona: "p-1", numeroDelPedido: 7 },
  {
    tipo: "CORREO_DEL_PEDIDO",
    cuando: DIA(11),
    persona: null,
    numeroDelPedido: 7,
    resultadoDelCorreo: "ENVIADO",
    intentoDelCorreo: 1,
  },
  { tipo: "CORRECCION", cuando: DIA(9), persona: "p-2" },
  { tipo: "PAGO_DECLARADO", cuando: DIA(12), persona: "p-3", fechaDePago: "2026-12-12" },
  { tipo: "PAGO_ANULADO", cuando: DIA(13), persona: "p-4" },
  { tipo: "CONCILIACION", cuando: DIA(8), persona: "p-5" },
  { tipo: "CONCILIACION_ANULADA", cuando: DIA(14), persona: "p-6" },
  { tipo: "PEDIDO_ANULADO", cuando: DIA(15), persona: "p-7", numeroDelPedido: 7 },
  { tipo: "FACTURA_ANULADA", cuando: DIA(16), persona: "p-8" },
];

describe("el rastro de una factura", () => {
  it("la vista completa trae todo, del más nuevo al más viejo, con la persona de cada hecho (el sistema no tiene)", () => {
    const r = armarElRastro(HECHOS, "COMPLETA");
    expect(r.map((h) => h.tipo)).toEqual([
      "FACTURA_ANULADA",
      "PEDIDO_ANULADO",
      "CONCILIACION_ANULADA",
      "PAGO_ANULADO",
      "PAGO_DECLARADO",
      "CORREO_DEL_PEDIDO",
      "PEDIDO_DE_PAGO",
      "CORRECCION",
      "CONCILIACION",
      "FACTURA_CARGADA",
    ]);
    expect(r[0]).toEqual({
      tipo: "FACTURA_ANULADA",
      cuando: DIA(16).toISOString(),
      persona: "p-8",
    });
    const correo = r.find((h) => h.tipo === "CORREO_DEL_PEDIDO");
    expect(correo).toStrictEqual({
      tipo: "CORREO_DEL_PEDIDO",
      cuando: DIA(11).toISOString(),
      numeroDelPedido: 7,
      resultadoDelCorreo: "ENVIADO",
      intentoDelCorreo: 1,
    });
    expect(Object.keys(correo ?? {})).not.toContain("persona");
  });

  it("el empleado ve solo el resultado (pedido, pago y conciliación con su fecha): la persona SOLO en el pedido y en «cargada por»; SIN correo, intentos ni correcciones", () => {
    const r = armarElRastro(HECHOS, "DEL_EMPLEADO");
    expect(r.map((h) => h.tipo)).toEqual([
      "PEDIDO_ANULADO",
      "CONCILIACION_ANULADA",
      "PAGO_ANULADO",
      "PAGO_DECLARADO",
      "PEDIDO_DE_PAGO",
      "CONCILIACION",
      "FACTURA_CARGADA",
    ]);
    expect(r).toStrictEqual([
      { tipo: "PEDIDO_ANULADO", cuando: DIA(15).toISOString(), numeroDelPedido: 7 },
      { tipo: "CONCILIACION_ANULADA", cuando: DIA(14).toISOString() },
      { tipo: "PAGO_ANULADO", cuando: DIA(13).toISOString() },
      { tipo: "PAGO_DECLARADO", cuando: DIA(12).toISOString(), fechaDePago: "2026-12-12" },
      {
        tipo: "PEDIDO_DE_PAGO",
        cuando: DIA(10).toISOString(),
        persona: "p-1",
        numeroDelPedido: 7,
      },
      { tipo: "CONCILIACION", cuando: DIA(8).toISOString() },
      { tipo: "FACTURA_CARGADA", cuando: DIA(1).toISOString(), persona: "p-0" },
    ]);
    const clavesPorTipo = new Map(r.map((h) => [h.tipo, Object.keys(h).sort()]));
    expect(clavesPorTipo.get("PEDIDO_DE_PAGO")).toEqual([
      "cuando",
      "numeroDelPedido",
      "persona",
      "tipo",
    ]);
    for (const tipo of ["PEDIDO_ANULADO", "PAGO_ANULADO", "CONCILIACION_ANULADA", "CONCILIACION"]) {
      expect(clavesPorTipo.get(tipo as never) ?? [], tipo).not.toContain("persona");
    }
    const clavesVistas = new Set(r.flatMap((h) => Object.keys(h)));
    for (const prohibida of ["resultadoDelCorreo", "intentoDelCorreo"]) {
      expect(clavesVistas.has(prohibida), prohibida).toBe(false);
    }
  });

  it("sin hechos, la lista está vacía en las dos vistas; las fechas iguales no reordenan lo ya ordenado", () => {
    expect(armarElRastro([], "COMPLETA")).toEqual([]);
    expect(armarElRastro([], "DEL_EMPLEADO")).toEqual([]);
    const iguales: readonly HechoLeido[] = [
      { tipo: "PAGO_DECLARADO", cuando: DIA(1), persona: "a", fechaDePago: "2026-12-01" },
      { tipo: "CONCILIACION", cuando: DIA(1), persona: "b" },
    ];
    expect(armarElRastro(iguales, "COMPLETA").map((h) => h.tipo)).toEqual([
      "PAGO_DECLARADO",
      "CONCILIACION",
    ]);
  });

  it("aunque un hecho permitido al empleado traiga datos de correo, la vista del empleado los saca (el filtro no depende de qué tipos traen qué)", () => {
    const raro: readonly HechoLeido[] = [
      {
        tipo: "PEDIDO_DE_PAGO",
        cuando: DIA(3),
        persona: "p-9",
        numeroDelPedido: 4,
        resultadoDelCorreo: "FALLO_DEFINITIVO",
        intentoDelCorreo: 2,
      },
    ];
    expect(armarElRastro(raro, "DEL_EMPLEADO")).toStrictEqual([
      { tipo: "PEDIDO_DE_PAGO", cuando: DIA(3).toISOString(), persona: "p-9", numeroDelPedido: 4 },
    ]);
    expect(armarElRastro(raro, "COMPLETA")).toStrictEqual([
      {
        tipo: "PEDIDO_DE_PAGO",
        cuando: DIA(3).toISOString(),
        persona: "p-9",
        numeroDelPedido: 4,
        resultadoDelCorreo: "FALLO_DEFINITIVO",
        intentoDelCorreo: 2,
      },
    ]);
    // Solo el resultado o solo el intento: cada dato se copia por separado.
    const soloIntento: readonly HechoLeido[] = [
      { tipo: "CORREO_DEL_PEDIDO", cuando: DIA(2), persona: null, intentoDelCorreo: 3 },
      { tipo: "CORREO_DEL_PEDIDO", cuando: DIA(1), persona: null, resultadoDelCorreo: "ENVIADO" },
    ];
    expect(armarElRastro(soloIntento, "COMPLETA")).toStrictEqual([
      { tipo: "CORREO_DEL_PEDIDO", cuando: DIA(2).toISOString(), intentoDelCorreo: 3 },
      { tipo: "CORREO_DEL_PEDIDO", cuando: DIA(1).toISOString(), resultadoDelCorreo: "ENVIADO" },
    ]);
  });
});
