import { describe, expect, it } from "vitest";
import { armarElLibro } from "../modulos/compras/dominio/libro-iva/armar-libro";
import type { ComprobanteParaElLibro } from "../modulos/compras/dominio/libro-iva/datos";
import { hojaDelLibroIva } from "./libro-iva-web";
import { nombreDelArchivoDelLibroIva } from "./libro-iva-textos";

const base: ComprobanteParaElLibro = {
  id: "00000000-0000-4000-8000-000000000001",
  clase: "FACTURA",
  tipo: "FACTURA_A",
  puntoDeVenta: 4,
  numero: 123,
  fechaDelComprobante: "2026-10-15",
  fechaDeNegocio: "2026-10-16",
  periodo: null,
  naturaleza: "MERCADERIA",
  proveedorCuit: null,
  proveedorRazonSocial: "Proveedor SA",
  importesPorAlicuota: [
    { alicuota: "21", neto: "1000.00", iva: "210.00" },
    { alicuota: "10.5", neto: "100.00", iva: "10.50" },
  ],
  netoGravado: "1100.00",
  noGravado: "0.00",
  exento: "0.00",
  iva: "220.50",
  tributos: [],
  tributosTotal: "0.00",
  creditoFiscalComputable: "220.50",
  totalCalculado: "1320.50",
  estado: "REGISTRADO",
  anuladoEn: null,
  motivoDeAnulacion: null,
};
const rango = {
  desde: "2026-10-01",
  hasta: "2026-10-31",
  mesDesde: "2026-10",
  mesHasta: "2026-10",
};

describe("hojaDelLibroIva", () => {
  const anulada = {
    ...base,
    id: "00000000-0000-4000-8000-000000000002",
    estado: "ANULADO" as const,
    anuladoEn: new Date("2026-10-20T15:00:00Z"),
    motivoDeAnulacion: "Duplicada",
  };
  const hoja = hojaDelLibroIva(armarElLibro([base, anulada], rango));

  it("trae una columna por encabezado en cada fila, también en los totales", () => {
    for (const fila of hoja.filas) expect(fila).toHaveLength(hoja.encabezados.length);
  });
  it("los encabezados por alícuota salen con coma decimal y solo de las alícuotas que aparecen", () => {
    expect(hoja.encabezados).toContain("Neto gravado 21 %");
    expect(hoja.encabezados).toContain("IVA 10,5 %");
    expect(hoja.encabezados.some((e) => e.includes("27"))).toBe(false);
  });
  it("una fila por comprobante, otra por la anulación y al final los totales, con la hoja con el título aprobado", () => {
    expect(hoja.nombre).toBe("Libro IVA Compras");
    expect(hoja.filas).toHaveLength(3);
    // El comprobante y su anulación suman cero: la fila de totales lo muestra.
    const totales = hoja.filas.at(-1);
    expect(totales?.at(0)).toEqual({ tipo: "texto", valor: "Total" });
    const iTotal = hoja.encabezados.indexOf("Total", 1);
    expect(totales?.[iTotal]).toEqual({ tipo: "decimal", valor: "0.00", decimales: 2 });
  });
  it("el dinero sale como texto decimal exacto (nunca un number), la anulación lleva marca y motivo y el CUIT ausente queda vacío", () => {
    const [comprobante, anul] = hoja.filas;
    const iTotal = hoja.encabezados.indexOf("Total", 1);
    expect(comprobante?.[iTotal]).toEqual({ tipo: "decimal", valor: "1320.50", decimales: 2 });
    expect(anul?.[iTotal]).toEqual({ tipo: "decimal", valor: "-1320.50", decimales: 2 });
    expect(comprobante?.[1]).toBeNull();
    expect(anul?.[1]).toEqual({ tipo: "texto", valor: "Anulación" });
    expect(anul?.at(-1)).toEqual({ tipo: "texto", valor: "Duplicada" });
    expect(comprobante?.[6]).toBeNull();
  });
  it("sin comprobantes solo queda la fila de totales en cero", () => {
    const vacia = hojaDelLibroIva(armarElLibro([], rango));
    expect(vacia.filas).toHaveLength(1);
  });
});

describe("el nombre del archivo", () => {
  it("lleva el título, el período y la fecha de descarga, sin espacios", () => {
    expect(nombreDelArchivoDelLibroIva("2026-10-01", "2026-10-31", "2026-12-05")).toBe(
      "Libro_IVA_Compras_2026-10-01_2026-10-31_2026-12-05.xlsx",
    );
  });
});
