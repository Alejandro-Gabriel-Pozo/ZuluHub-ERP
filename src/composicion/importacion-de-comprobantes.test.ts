import { describe, expect, it } from "vitest";
import { BYTES_MAXIMOS_DEL_ARCHIVO } from "../modulos/venta_sin_emision/publico";
import {
  armarCsvSintetico,
  armarExcelSintetico,
  CASOS_SINTETICOS,
  type CasoSintetico,
  CUIT_DE_LA_EMPRESA_DE_PRUEBA,
  MOTIVO_ESPERADO,
} from "../../test/utilidades/archivo-sintetico-de-arca";
import { leerArchivoDeComprobantes } from "./importacion-de-comprobantes";

const ACEPTADOS = CASOS_SINTETICOS.filter((c) => MOTIVO_ESPERADO[c.nombre] === undefined);
const RECHAZADOS = CASOS_SINTETICOS.filter((c) => MOTIVO_ESPERADO[c.nombre] !== undefined);

function leer(bytes: Uint8Array, cuit: string = CUIT_DE_LA_EMPRESA_DE_PRUEBA) {
  const r = leerArchivoDeComprobantes(bytes, cuit);
  if (!r.ok) throw new Error(`se esperaba leer el archivo: ${JSON.stringify(r.error)}`);
  return r.valor;
}

describe("leer un archivo de ARCA (los dos formatos llegan al mismo modelo)", () => {
  const csv = leer(armarCsvSintetico());
  const excel = leer(armarExcelSintetico());

  it("cada formato se reconoce por su contenido", () => {
    expect(csv.formato).toBe("CSV");
    expect(excel.formato).toBe("EXCEL");
  });

  it("entran los casos buenos y van a «Con problemas» los malos, cada uno con su motivo", () => {
    for (const lectura of [csv, excel]) {
      expect(lectura.filas).toHaveLength(ACEPTADOS.length);
      expect(lectura.conProblemas.map((p) => p.motivo).sort()).toEqual(
        RECHAZADOS.map((c) => MOTIVO_ESPERADO[c.nombre]).sort(),
      );
    }
  });

  it("CONVERGENCIA: el mismo comprobante como Excel y como CSV da la misma fila (salvo el número de fila del archivo)", () => {
    const sinOrigen = (filas: typeof csv.filas) => filas.map((f) => ({ ...f, filaDeOrigen: 0 }));
    expect(sinOrigen(excel.filas)).toEqual(sinOrigen(csv.filas));
    // La fila de origen cuenta desde la 1 de la hoja: el CSV tiene 1 de encabezado y el Excel 1 de título y 1 de encabezado.
    expect(excel.filas[0]?.filaDeOrigen).toBe((csv.filas[0]?.filaDeOrigen ?? 0) + 1);
  });

  it("el mismo archivo leído dos veces da lo mismo (determinista)", () => {
    expect(leer(armarCsvSintetico())).toEqual(csv);
    expect(leer(armarExcelSintetico())).toEqual(excel);
  });

  it("un tique entra sin CAE ni documento y no figura como error; el 81 lleva el documento", () => {
    const tiques = csv.filas.filter((f) => f.tipo === "TIQUE");
    expect(tiques.length).toBeGreaterThan(0);
    for (const t of tiques) {
      expect(t.cae).toBeNull();
      expect(t.receptor).toBeNull();
    }
    const tiqueA = csv.filas.find((f) => f.tipo === "TIQUE_FACTURA_A");
    expect(tiqueA?.cae).toBeNull();
    expect(tiqueA?.receptor).toEqual({ codigoDeTipoDeDocumento: 80, numero: "20123456786" });
    const soloTotal = tiques.find((t) => t.soloConElTotal);
    expect(soloTotal?.totalEnCentavos).toBe(80_000n);
    expect(soloTotal?.conAlarma).toBe(false);
  });

  it("la tolerancia: 0,00, 0,05 y 0,10 sin marca; 0,11 con marca", () => {
    const marca = (numero: number) =>
      csv.filas.find((f) => f.puntoDeVenta === 1 && f.numero === numero)?.conAlarma;
    expect(marca(1)).toBe(false); // 0,00
    expect(marca(4)).toBe(false); // 0,05
    expect(marca(5)).toBe(false); // 0,10
    expect(marca(6)).toBe(true); // 0,11
  });

  it("la factura T entra con los importes tal como vienen, el reintegro derivado y marcado, y sin alarma", () => {
    const t = csv.filas.find((f) => f.tipo === "FACTURA_T");
    expect(t?.reintegro).toEqual({ importeEnCentavos: 13_190_085n, derivado: true });
    expect(t?.totalEnCentavos).toBe(62_809_917n);
    expect(t?.ivaTotalDeArcaEnCentavos).toBe(13_190_083n);
    expect(t?.conAlarma).toBe(false);
    // Solo la T tiene reintegro.
    expect(csv.filas.filter((f) => f.reintegro !== null)).toHaveLength(1);
  });

  it("la nota de crédito con importes positivos entra como nota y sin invertir el signo", () => {
    const nota = csv.filas.find((f) => f.tipo === "NOTA_CREDITO_B");
    expect(nota?.totalEnCentavos).toBe(100_000n);
  });

  it("guarda el IVA de ARCA y, aparte, el calculado por el sistema", () => {
    const f = csv.filas.find((x) => x.puntoDeVenta === 1 && x.numero === 3);
    expect(f?.ivaTotalDeArcaEnCentavos).toBe(21_001n);
    expect(f?.ivaTotalCalculadoEnCentavos).toBe(21_000n);
    expect(f?.diferencias.ivaDeArcaContraElCalculado).toBe(1n);
  });
});

describe("rechazos del archivo entero", () => {
  it("el reporte de otra empresa nunca entra, y el mensaje no dice ningún CUIT", () => {
    const r = leerArchivoDeComprobantes(
      armarExcelSintetico("30712345678"),
      CUIT_DE_LA_EMPRESA_DE_PRUEBA,
    );
    expect(r).toEqual({ ok: false, error: { codigo: "ARCHIVO_DE_OTRO_CUIT" } });
  });

  it("un archivo vacío o de otro tipo se rechaza", () => {
    expect(leerArchivoDeComprobantes(new Uint8Array(0), CUIT_DE_LA_EMPRESA_DE_PRUEBA)).toEqual({
      ok: false,
      error: { codigo: "ARCHIVO_VACIO" },
    });
    const texto = leerArchivoDeComprobantes(
      new TextEncoder().encode("hola"),
      CUIT_DE_LA_EMPRESA_DE_PRUEBA,
    );
    expect(texto.ok).toBe(false);
  });

  it("un archivo que pasa el tope de tamaño se rechaza entero", () => {
    const grande = new Uint8Array(BYTES_MAXIMOS_DEL_ARCHIVO + 1).fill(65);
    expect(leerArchivoDeComprobantes(grande, CUIT_DE_LA_EMPRESA_DE_PRUEBA)).toEqual({
      ok: false,
      error: { codigo: "ARCHIVO_DEMASIADO_GRANDE" },
    });
  });

  it("un archivo con una columna de otro nombre se rechaza entero y dice cuál falta y cuál sobra", () => {
    const texto = new TextDecoder()
      .decode(armarCsvSintetico())
      .replace('"Imp. Total"', '"Importe Total"');
    const r = leerArchivoDeComprobantes(
      new TextEncoder().encode(texto),
      CUIT_DE_LA_EMPRESA_DE_PRUEBA,
    );
    expect(r).toEqual({
      ok: false,
      error: {
        codigo: "ENCABEZADO_NO_COINCIDE",
        faltan: ["Imp. Total"],
        sobran: ["Importe Total"],
      },
    });
  });
});

describe("el dinero del Excel se lee del TEXTO de la celda, nunca como número de punto flotante", () => {
  const BASE = CASOS_SINTETICOS[0];
  if (BASE === undefined) throw new Error("falta el caso base");
  const conTotal = (total: string, numero: number) => ({
    ...BASE,
    nombre: `total ${total}`,
    numeroDesde: numero,
    netoTotal: "0.00",
    totalIva: "0.00",
    neto21: "0.00",
    iva21: "0.00",
    total,
  });
  const leerTotales = (totales: string[]) => {
    const casos = totales.map((t, i) => conTotal(t, 100 + i));
    return leer(armarExcelSintetico(CUIT_DE_LA_EMPRESA_DE_PRUEBA, casos));
  };

  it("10000000.01 queda exacto (un float de 32 bits o un redondeo lo corre)", () => {
    const lectura = leerTotales(["10000000.01", "9007199254740.99", "0.10", "0.30"]);
    expect(lectura.filas.map((f) => f.totalEnCentavos)).toEqual([
      1_000_000_001n,
      900_719_925_474_099n,
      10n,
      30n,
    ]);
  });

  it("un valor guardado como float impreciso (0.1 + 0.2) o con notación científica NO entra: «Con problemas»", () => {
    const lectura = leerTotales(["0.30000000000000004", "1E-7", "1.0E+3", "1234.567"]);
    expect(lectura.filas).toHaveLength(0);
    expect(lectura.conProblemas.map((p) => p.motivo)).toEqual([
      "IMPORTE_INVALIDO",
      "IMPORTE_INVALIDO",
      "IMPORTE_INVALIDO",
      "IMPORTE_INVALIDO",
    ]);
  });

  it("un documento numérico sin ceros a la izquierda (el DNI de 6 dígitos) y una denominación vacía entran", () => {
    const caso: CasoSintetico = {
      ...BASE,
      numeroDesde: 300,
      documento: { codigo: 96, numero: "123456" },
    };
    // Sin denominación: se omite la clave (el tipo no admite `undefined` explícito).
    delete (caso as { denominacion?: string }).denominacion;
    const lectura = leer(armarExcelSintetico(CUIT_DE_LA_EMPRESA_DE_PRUEBA, [caso]));
    expect(lectura.filas[0]).toMatchObject({
      receptor: { codigoDeTipoDeDocumento: 96, numero: "123456" },
      denominacion: null,
    });
  });
});
