import { describe, expect, it } from "vitest";
import { nombresDeColumnas } from "./encabezados";
import { formatoPorContenido, interpretarTabla } from "./interpretar-tabla";
import type { TablaDeCeldas } from "./tabla";

const CUIT = "33693450239";
const TITULO = `Mis Comprobantes Emitidos - CUIT ${CUIT}`;

function filaDeDatos(
  formato: "CSV" | "EXCEL",
  numero: string,
  cambios: Record<string, string | null> = {},
): (string | null)[] {
  const base: Record<string, string | null> =
    formato === "CSV"
      ? {
          "Fecha de Emisión": "2026-11-02",
          "Tipo de Comprobante": "6",
          "Imp. Total": "1210,00",
          "Imp. Neto Gravado Total": "1000,00",
          "Total IVA": "210,00",
          "Imp. Neto Gravado IVA 21%": "1000,00",
          "IVA 21%": "210,00",
          "Tipo Cambio": "1,00",
        }
      : {
          Fecha: "02/11/2026",
          Tipo: "6 - Factura B",
          "Imp. Total": "1210.00",
          "Neto Gravado Total": "1000.00",
          "Total IVA": "210.00",
          "Neto Grav. IVA 21%": "1000.00",
          "IVA 21%": "210.00",
          "Tipo Cambio": "1.00",
        };
  const todas: Record<string, string | null> = {
    ...base,
    "Punto de Venta": "1",
    "Número Desde": numero,
    "Número Hasta": numero,
    Moneda: "$",
    ...cambios,
  };
  return nombresDeColumnas(formato).map((n) => todas[n] ?? null);
}

const csv = (...filas: (string | null)[][]): TablaDeCeldas => [
  [...nombresDeColumnas("CSV")],
  ...filas,
];
const excel = (...filas: (string | null)[][]): TablaDeCeldas => [
  [TITULO],
  [...nombresDeColumnas("EXCEL")],
  ...filas,
];

describe("el CSV: el encabezado es la fila 1", () => {
  it("lee las filas y cuenta la fila de origen desde la 1 del archivo", () => {
    const r = interpretarTabla(csv(filaDeDatos("CSV", "1"), filaDeDatos("CSV", "2")), "CSV", CUIT);
    expect(r.ok && r.valor.filas.map((f) => [f.numero, f.filaDeOrigen])).toEqual([
      [1, 2],
      [2, 3],
    ]);
  });

  it("un CSV no trae CUIT: el de la empresa no se mira", () => {
    expect(interpretarTabla(csv(filaDeDatos("CSV", "1")), "CSV", "30712345678").ok).toBe(true);
  });

  it("una tabla vacía no tiene encabezado", () => {
    expect(interpretarTabla([], "CSV", CUIT)).toEqual({
      ok: false,
      error: { codigo: "SIN_ENCABEZADO" },
    });
    expect(interpretarTabla([[null, null]], "CSV", CUIT)).toEqual({
      ok: false,
      error: { codigo: "SIN_ENCABEZADO" },
    });
  });

  it("un encabezado que no es el del CSV se rechaza entero con lo que falta y lo que sobra", () => {
    const tabla: TablaDeCeldas = [
      ["Fecha", "Tipo"],
      ["1", "2"],
    ];
    const r = interpretarTabla(tabla, "CSV", CUIT);
    expect(r.ok).toBe(false);
    if (!r.ok && r.error.codigo === "ENCABEZADO_NO_COINCIDE") {
      expect(r.error.faltan).toHaveLength(28);
      expect(r.error.sobran).toEqual(["Fecha", "Tipo"]);
    }
  });
});

describe("el Excel: título con el CUIT en la fila 1 y encabezado en la 2", () => {
  it("lee las filas desde la 3", () => {
    const r = interpretarTabla(excel(filaDeDatos("EXCEL", "1")), "EXCEL", CUIT);
    expect(r.ok && r.valor.filas[0]?.filaDeOrigen).toBe(3);
  });

  it("el reporte de otra empresa se rechaza entero, y el error no dice ningún CUIT", () => {
    const r = interpretarTabla(excel(filaDeDatos("EXCEL", "1")), "EXCEL", "30712345678");
    expect(r).toEqual({ ok: false, error: { codigo: "ARCHIVO_DE_OTRO_CUIT" } });
    expect(JSON.stringify(r)).not.toContain(CUIT);
    expect(JSON.stringify(r)).not.toContain("30712345678");
  });

  it.each([
    "Mis Comprobantes Emitidos",
    "Mis Comprobantes Emitidos - CUIT 3369345023",
    "Mis Comprobantes Emitidos - CUIT 336934502390",
    "Mis Comprobantes Emitidos - CUIT 33-69345023-9",
    "Mis Comprobantes Recibidos - CUIT 33693450239",
    "mis comprobantes emitidos - cuit 33693450239",
    "Otra cosa 33693450239",
    "",
  ])("un título ilegible (%j) cierra el archivo: nunca se importa sin el control", (titulo) => {
    const tabla: TablaDeCeldas = [[titulo], [...nombresDeColumnas("EXCEL")]];
    expect(interpretarTabla(tabla, "EXCEL", CUIT)).toEqual({
      ok: false,
      error: { codigo: "TITULO_ILEGIBLE" },
    });
  });

  it("sin título (el CSV leído como Excel) o con celdas de más en la fila del título, se rechaza", () => {
    expect(interpretarTabla(csv(), "EXCEL", CUIT).ok).toBe(false);
    const conExtra: TablaDeCeldas = [[TITULO, "algo"], [...nombresDeColumnas("EXCEL")]];
    expect(interpretarTabla(conExtra, "EXCEL", CUIT)).toEqual({
      ok: false,
      error: { codigo: "TITULO_ILEGIBLE" },
    });
  });

  it("el título admite espacios alrededor del guion y de CUIT", () => {
    const tabla: TablaDeCeldas = [
      [`  Mis Comprobantes Emitidos  -  CUIT   ${CUIT} `],
      [...nombresDeColumnas("EXCEL")],
    ];
    expect(interpretarTabla(tabla, "EXCEL", CUIT).ok).toBe(true);
  });

  it("falta la fila del encabezado", () => {
    expect(interpretarTabla([[TITULO]], "EXCEL", CUIT)).toEqual({
      ok: false,
      error: { codigo: "SIN_ENCABEZADO" },
    });
  });
});

describe("las filas de datos", () => {
  it("el orden de las columnas es libre", () => {
    const encabezado = [...nombresDeColumnas("CSV")].reverse();
    const fila = [...filaDeDatos("CSV", "5")].reverse();
    const r = interpretarTabla([encabezado, fila], "CSV", CUIT);
    expect(r.ok && r.valor.filas[0]?.numero).toBe(5);
  });

  it("una fila toda vacía se ignora y la cuenta de filas del archivo no se corre", () => {
    const r = interpretarTabla(
      csv([], filaDeDatos("CSV", "1"), [null, null], filaDeDatos("CSV", "2")),
      "CSV",
      CUIT,
    );
    expect(r.ok && r.valor.filas.map((f) => f.filaDeOrigen)).toEqual([3, 5]);
  });

  it("una fila con celdas de más que el encabezado va a «Con problemas»; una corta se lee con celdas vacías", () => {
    const larga = [...filaDeDatos("CSV", "1"), "sobra"];
    const corta = filaDeDatos("CSV", "2").slice(0, 27);
    const r = interpretarTabla(csv(larga, corta), "CSV", CUIT);
    expect(r.ok && r.valor.conProblemas).toEqual([
      { filaDeOrigen: 2, motivo: "FILA_MAL_FORMADA" },
      { filaDeOrigen: 3, motivo: "IMPORTE_INVALIDO" }, // la corta se lee con celdas vacías y le falta el total
    ]);
    expect(r.ok && r.valor.filas).toHaveLength(0);
  });

  it("un número repetido DENTRO del archivo deja la primera y manda las demás a «Con problemas»; el mismo número en otro punto o tipo no es repetido", () => {
    const otroPunto = filaDeDatos("CSV", "1", { "Punto de Venta": "2" });
    const otroTipo = filaDeDatos("CSV", "1", { "Tipo de Comprobante": "1" });
    const r = interpretarTabla(
      csv(
        filaDeDatos("CSV", "1"),
        filaDeDatos("CSV", "1"),
        otroPunto,
        otroTipo,
        filaDeDatos("CSV", "1"),
      ),
      "CSV",
      CUIT,
    );
    expect(r.ok && r.valor.filas.map((f) => f.filaDeOrigen)).toEqual([2, 4, 5]);
    expect(r.ok && r.valor.conProblemas).toEqual([
      { filaDeOrigen: 3, motivo: "REPETIDA_EN_EL_ARCHIVO" },
      { filaDeOrigen: 6, motivo: "REPETIDA_EN_EL_ARCHIVO" },
    ]);
  });

  it("una fila rara no tumba a las demás", () => {
    const rara = filaDeDatos("CSV", "2", { "Tipo de Comprobante": "82" });
    const r = interpretarTabla(
      csv(filaDeDatos("CSV", "1"), rara, filaDeDatos("CSV", "3")),
      "CSV",
      CUIT,
    );
    expect(r.ok && r.valor.filas.map((f) => f.numero)).toEqual([1, 3]);
    expect(r.ok && r.valor.conProblemas).toEqual([
      { filaDeOrigen: 3, motivo: "TIPO_NO_SOPORTADO" },
    ]);
  });

  it("los espacios de las puntas de una celda no cuentan y una celda de solo espacios es ausente", () => {
    const fila = filaDeDatos("CSV", " 7 ", { "Cód. Autorización": "   " });
    const r = interpretarTabla(csv(fila), "CSV", CUIT);
    expect(r.ok && r.valor.filas[0]).toMatchObject({ numero: 7, cae: null });
  });
});

describe("el formato se decide por el contenido", () => {
  it("la firma ZIP es Excel; todo lo demás se intenta como CSV (y falla ahí si no lo es)", () => {
    expect(formatoPorContenido(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0]))).toBe("EXCEL");
    expect(formatoPorContenido(new TextEncoder().encode("a;b"))).toBe("CSV");
    expect(formatoPorContenido(new Uint8Array([0x50, 0x4b, 0x03]))).toBe("CSV");
    expect(formatoPorContenido(new Uint8Array([0x50, 0x4b, 0x05, 0x06]))).toBe("CSV"); // un ZIP vacío
    expect(formatoPorContenido(new Uint8Array(0))).toBe("CSV");
  });
});
