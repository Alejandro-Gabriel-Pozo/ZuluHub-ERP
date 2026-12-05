import { describe, expect, it } from "vitest";
import type { InformeDeGasto } from "../modulos/compras/publico";
import { armarElInformeParaMostrar, hojasDelInforme } from "./gasto-por-rubro-web";
import { nombreDelArchivoDelGastoPorRubro, notaDelIva } from "./gasto-por-rubro-textos";

const S1 = "00000000-0000-4000-8000-000000000001";
const vacio: InformeDeGasto = {
  desde: "2026-11-01",
  hasta: "2026-11-30",
  mesDesde: "2026-11",
  mesHasta: "2026-11",
  filas: [],
  totales: { compras: "0.00", caja: "0.00", total: "0.00" },
  salidasConFactura: [],
};
const conDatos: InformeDeGasto = {
  ...vacio,
  filas: [
    {
      rubroId: "r1",
      rubro: "Limpieza",
      sucursalId: S1,
      mes: "2026-11",
      compras: "100.01",
      caja: "50.00",
      total: "150.01",
    },
    {
      rubroId: null,
      rubro: null,
      sucursalId: null,
      mes: "2026-11",
      compras: "0.00",
      caja: "7.00",
      total: "7.00",
    },
  ],
  totales: { compras: "100.01", caja: "57.00", total: "157.01" },
  salidasConFactura: [
    {
      salidaId: "s9",
      rubroId: "r1",
      rubro: "Limpieza",
      sucursalId: S1,
      mes: "2026-11",
      importe: "605.00",
      gastoId: "g9",
    },
  ],
};
const sucursales = new Map([[S1, "Casa central"]]);

describe("armarElInformeParaMostrar", () => {
  const i = armarElInformeParaMostrar(conDatos, sucursales);
  it("las columnas son las aprobadas y cada fila trae una celda por columna", () => {
    expect(i.principal.encabezados).toEqual([
      "Período",
      "Rubro",
      "Sucursal",
      "Compras",
      "Caja",
      "Total",
    ]);
    for (const fila of [...i.principal.filas, i.totales]) expect(fila).toHaveLength(6);
    expect(i.conFactura.encabezados).toEqual(["Período", "Rubro", "Sucursal", "Importe"]);
    expect(i.principal.nombre).toBe("Gasto por rubro y sucursal");
    expect(i.conFactura.nombre).toBe("Salidas con factura");
  });
  it("«Sin rubro» y «Sin sucursal» son filas explícitas, no vacíos; el mes sale como MM/AAAA", () => {
    expect(i.principal.filas[1]?.slice(0, 3)).toEqual([
      { tipo: "texto", valor: "11/2026" },
      { tipo: "texto", valor: "Sin rubro" },
      { tipo: "texto", valor: "Sin sucursal (administración central)" },
    ]);
    expect(i.principal.filas[0]?.[2]).toEqual({ tipo: "texto", valor: "Casa central" });
  });
  it("el dinero sale como texto decimal exacto (nunca un number) y la fila de totales los suma", () => {
    expect(i.principal.filas[0]?.slice(3)).toEqual([
      { tipo: "decimal", valor: "100.01", decimales: 2 },
      { tipo: "decimal", valor: "50.00", decimales: 2 },
      { tipo: "decimal", valor: "150.01", decimales: 2 },
    ]);
    expect(i.totales.at(-1)).toEqual({ tipo: "decimal", valor: "157.01", decimales: 2 });
  });
});

describe("LA NOTA «Las salidas de caja no discriminan IVA» se ve SIEMPRE", () => {
  const ultimaFila = (informe: InformeDeGasto) => {
    const hoja = hojasDelInforme(armarElInformeParaMostrar(informe, sucursales))[0];
    return hoja?.filas.at(-1)?.[0];
  };
  const nota = { tipo: "texto", valor: "Las salidas de caja no discriminan IVA" };

  it("el texto es el aprobado", () => {
    expect(notaDelIva()).toBe("Las salidas de caja no discriminan IVA");
  });
  it("con datos de las dos fuentes", () => {
    expect(armarElInformeParaMostrar(conDatos, sucursales).nota).toBe(notaDelIva());
    expect(ultimaFila(conDatos)).toEqual(nota);
  });
  it("sin ninguna fila (el filtro no trae nada)", () => {
    expect(armarElInformeParaMostrar(vacio, sucursales).nota).toBe(notaDelIva());
    expect(ultimaFila(vacio)).toEqual(nota);
  });
  it("aunque una de las dos fuentes dé cero (solo Compras o solo Caja)", () => {
    const soloCompras: InformeDeGasto = {
      ...vacio,
      filas: [{ ...conDatos.filas[0]!, caja: "0.00", total: "100.01" }],
      totales: { compras: "100.01", caja: "0.00", total: "100.01" },
    };
    const soloCaja: InformeDeGasto = {
      ...vacio,
      filas: [{ ...conDatos.filas[0]!, compras: "0.00", total: "50.00" }],
      totales: { compras: "0.00", caja: "50.00", total: "50.00" },
    };
    for (const informe of [soloCompras, soloCaja]) {
      expect(armarElInformeParaMostrar(informe, sucursales).nota).toBe(notaDelIva());
      expect(ultimaFila(informe)).toEqual(nota);
    }
  });
});

describe("hojasDelInforme", () => {
  it("son dos hojas: la principal (filas, totales y nota) y la de las salidas con factura, con sus encabezados aunque no haya ninguna", () => {
    const hojas = hojasDelInforme(armarElInformeParaMostrar(vacio, sucursales));
    expect(hojas.map((h) => h.nombre)).toEqual([
      "Gasto por rubro y sucursal",
      "Salidas con factura",
    ]);
    expect(hojas[0]?.filas).toHaveLength(2);
    expect(hojas[1]?.filas).toEqual([]);
    expect(hojas[1]?.encabezados).toHaveLength(4);
    for (const fila of hojas[0]?.filas ?? []) expect(fila).toHaveLength(6);
  });
});

describe("el nombre del archivo", () => {
  it("lleva el título, el período y la fecha de descarga, sin espacios", () => {
    expect(nombreDelArchivoDelGastoPorRubro("2026-10-01", "2026-10-31", "2026-12-05")).toBe(
      "Gasto_por_rubro_y_sucursal_2026-10-01_2026-10-31_2026-12-05.xlsx",
    );
  });
});
