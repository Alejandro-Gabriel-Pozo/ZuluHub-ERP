import { armarXlsxDePrueba, type CeldaDePrueba } from "./xlsx-de-prueba";
import { nombresDeColumnas } from "../../src/modulos/venta_sin_emision/dominio/importacion/encabezados";

/**
 * El archivo SINTÉTICO de «Mis Comprobantes Emitidos» para las pruebas de CVC-7 (brief PR-CVC-7 §13): los archivos reales traen datos personales y NO van al repositorio, ni siquiera sus encabezados con CUIT. Esto es DETERMINISTA
 * (sin reloj ni azar: el mismo código da los mismos bytes) y sale en los DOS formatos desde la MISMA lista de casos, así la prueba de convergencia compara lo mismo. Nombres tipo «Cliente de Prueba 001», DNI de prueba y los CUIT que ya
 * usa el repositorio (de nadie: `20123456786` de un receptor y `33693450239` de la empresa). Cada caso lleva el comportamiento que se espera de él.
 */
export const CUIT_DE_LA_EMPRESA_DE_PRUEBA = "33693450239";
const CUIT_DEL_RECEPTOR_DE_PRUEBA = "20123456786";

export type CasoSintetico = Readonly<{
  /** Qué es y qué se espera (para el mensaje de la prueba). */
  nombre: string;
  fecha: string; // AAAA-MM-DD, o texto raro para «fecha inválida»
  codigoDeTipo: number;
  puntoDeVenta: number;
  numeroDesde: number;
  numeroHasta?: number;
  cae?: string;
  /** Tipo de documento: código de ARCA (o 99) y número; sin ellos, sin documento. */
  documento?: Readonly<{ codigo: number; numero: string }>;
  denominacion?: string;
  moneda?: string;
  /** Importes en pesos con punto decimal ("1210.00"); los que faltan salen como «0,00» en el CSV y vacíos en el Excel solo si `sinImportes`. */
  neto0?: string;
  neto2_5?: string;
  neto5?: string;
  neto10_5?: string;
  neto21?: string;
  neto27?: string;
  iva2_5?: string;
  iva5?: string;
  iva10_5?: string;
  iva21?: string;
  iva27?: string;
  netoTotal?: string;
  noGravado?: string;
  exento?: string;
  otros?: string;
  totalIva?: string;
  total: string;
}>;

const CAE = (n: number): string => String(70000000000000 + n).slice(0, 14);

export const CASOS_SINTETICOS: readonly CasoSintetico[] = [
  {
    nombre: "factura A, 1 renglón, cierra exacto",
    fecha: "2026-11-02",
    codigoDeTipo: 1,
    puntoDeVenta: 1,
    numeroDesde: 1,
    cae: CAE(1),
    documento: { codigo: 80, numero: CUIT_DEL_RECEPTOR_DE_PRUEBA },
    denominacion: "Cliente de Prueba 001",
    neto21: "1000.00",
    iva21: "210.00",
    netoTotal: "1000.00",
    totalIva: "210.00",
    total: "1210.00",
  },
  {
    nombre: "factura B, 3 renglones al 21 % que dan 1 centavo por redondeo",
    fecha: "2026-11-02",
    codigoDeTipo: 6,
    puntoDeVenta: 1,
    numeroDesde: 2,
    cae: CAE(2),
    documento: { codigo: 96, numero: "30111222" },
    denominacion: "Cliente de Prueba 002",
    neto21: "8264.46",
    iva21: "1735.54",
    netoTotal: "8264.46",
    totalIva: "1735.54",
    total: "10000.00",
  },
  {
    nombre: "diferencia de IVA de 0,01 contra el calculado",
    fecha: "2026-11-03",
    codigoDeTipo: 1,
    puntoDeVenta: 1,
    numeroDesde: 3,
    cae: CAE(3),
    documento: { codigo: 80, numero: CUIT_DEL_RECEPTOR_DE_PRUEBA },
    denominacion: "Cliente de Prueba 003",
    neto21: "1000.00",
    iva21: "210.01",
    netoTotal: "1000.00",
    totalIva: "210.01",
    total: "1210.01",
  },
  {
    nombre: "factura B con diferencia de cierre de 0,05",
    fecha: "2026-11-03",
    codigoDeTipo: 6,
    puntoDeVenta: 1,
    numeroDesde: 4,
    cae: CAE(4),
    documento: { codigo: 96, numero: "30111223" },
    denominacion: "Cliente de Prueba 004",
    neto21: "1000.00",
    iva21: "210.00",
    netoTotal: "1000.00",
    totalIva: "210.00",
    total: "1210.05",
  },
  {
    nombre: "factura B con diferencia de cierre de 0,10 (sin marca)",
    fecha: "2026-11-03",
    codigoDeTipo: 6,
    puntoDeVenta: 1,
    numeroDesde: 5,
    cae: CAE(5),
    documento: { codigo: 96, numero: "30111224" },
    denominacion: "Cliente de Prueba 005",
    neto21: "1000.00",
    iva21: "210.00",
    netoTotal: "1000.00",
    totalIva: "210.00",
    total: "1210.10",
  },
  {
    nombre: "factura B con diferencia de cierre de 0,11 (con marca)",
    fecha: "2026-11-03",
    codigoDeTipo: 6,
    puntoDeVenta: 1,
    numeroDesde: 6,
    cae: CAE(6),
    documento: { codigo: 96, numero: "30111225" },
    denominacion: "Cliente de Prueba 006",
    neto21: "1000.00",
    iva21: "210.00",
    netoTotal: "1000.00",
    totalIva: "210.00",
    total: "1210.11",
  },
  {
    nombre: "factura A, 5 renglones, 21 % y 10,5 %",
    fecha: "2026-11-04",
    codigoDeTipo: 1,
    puntoDeVenta: 1,
    numeroDesde: 7,
    cae: CAE(7),
    documento: { codigo: 80, numero: CUIT_DEL_RECEPTOR_DE_PRUEBA },
    denominacion: "Cliente de Prueba 007",
    neto21: "1000.00",
    iva21: "210.00",
    neto10_5: "2000.00",
    iva10_5: "210.00",
    netoTotal: "3000.00",
    totalIva: "420.00",
    total: "3420.00",
  },
  {
    nombre: "factura B con alícuota 0 % y exento",
    fecha: "2026-11-04",
    codigoDeTipo: 6,
    puntoDeVenta: 1,
    numeroDesde: 8,
    cae: CAE(8),
    documento: { codigo: 96, numero: "30111226" },
    denominacion: "Cliente de Prueba 008",
    neto0: "500.00",
    exento: "300.00",
    netoTotal: "500.00",
    totalIva: "0.00",
    total: "800.00",
  },
  {
    nombre: "tique 83 con neto e IVA, sin CAE ni documento",
    fecha: "2026-11-05",
    codigoDeTipo: 83,
    puntoDeVenta: 2,
    numeroDesde: 1,
    neto21: "1239.67",
    iva21: "260.33",
    netoTotal: "1239.67",
    totalIva: "260.33",
    total: "1500.00",
  },
  {
    nombre: "tique 83 solo con el total",
    fecha: "2026-11-05",
    codigoDeTipo: 83,
    puntoDeVenta: 2,
    numeroDesde: 2,
    total: "800.00",
  },
  {
    nombre: "tique factura A 81, sin CAE y con documento",
    fecha: "2026-11-05",
    codigoDeTipo: 81,
    puntoDeVenta: 2,
    numeroDesde: 3,
    documento: { codigo: 80, numero: CUIT_DEL_RECEPTOR_DE_PRUEBA },
    denominacion: "Cliente de Prueba 011",
    neto21: "826.45",
    iva21: "173.55",
    netoTotal: "826.45",
    totalIva: "173.55",
    total: "1000.00",
  },
  {
    nombre: "factura B sin identificar justo debajo del tope",
    fecha: "2026-11-06",
    codigoDeTipo: 6,
    puntoDeVenta: 1,
    numeroDesde: 9,
    cae: CAE(9),
    documento: { codigo: 99, numero: "0" },
    denominacion: "Consumidor Final",
    neto21: "8264462.80",
    iva21: "1735537.19",
    netoTotal: "8264462.80",
    totalIva: "1735537.19",
    total: "9999999.99",
  },
  {
    nombre: "factura B sin identificar en el tope",
    fecha: "2026-11-06",
    codigoDeTipo: 6,
    puntoDeVenta: 1,
    numeroDesde: 10,
    cae: CAE(10),
    documento: { codigo: 99, numero: "0" },
    denominacion: "Consumidor Final",
    neto21: "8264462.81",
    iva21: "1735537.19",
    netoTotal: "8264462.81",
    totalIva: "1735537.19",
    total: "10000000.00",
  },
  {
    nombre: "factura T con el IVA que no suma al total (reintegro derivado)",
    fecha: "2026-11-07",
    codigoDeTipo: 195,
    puntoDeVenta: 1,
    numeroDesde: 11,
    cae: CAE(11),
    documento: { codigo: 94, numero: "123456789" },
    denominacion: "Cliente de Prueba 014",
    neto21: "628099.19",
    iva21: "131900.83",
    netoTotal: "628099.19",
    totalIva: "131900.83",
    total: "628099.17",
  },
  {
    nombre: "nota de crédito B con importes positivos y sin asociada",
    fecha: "2026-11-08",
    codigoDeTipo: 8,
    puntoDeVenta: 1,
    numeroDesde: 12,
    cae: CAE(12),
    documento: { codigo: 96, numero: "30111227" },
    denominacion: "Cliente de Prueba 015",
    neto21: "826.45",
    iva21: "173.55",
    netoTotal: "826.45",
    totalIva: "173.55",
    total: "1000.00",
  },
  {
    nombre: "nota de crédito con importes negativos (signo no esperado)",
    fecha: "2026-11-08",
    codigoDeTipo: 8,
    puntoDeVenta: 1,
    numeroDesde: 13,
    cae: CAE(13),
    documento: { codigo: 96, numero: "30111228" },
    denominacion: "Cliente de Prueba 016",
    neto21: "-826.45",
    iva21: "-173.55",
    netoTotal: "-826.45",
    totalIva: "-173.55",
    total: "-1000.00",
  },
  {
    nombre: "tipo no soportado (82)",
    fecha: "2026-11-08",
    codigoDeTipo: 82,
    puntoDeVenta: 1,
    numeroDesde: 14,
    cae: CAE(14),
    documento: { codigo: 96, numero: "30111229" },
    denominacion: "Cliente de Prueba 017",
    neto21: "1000.00",
    iva21: "210.00",
    netoTotal: "1000.00",
    totalIva: "210.00",
    total: "1210.00",
  },
  {
    nombre: "número repetido dentro del archivo (el de la primera factura A)",
    fecha: "2026-11-09",
    codigoDeTipo: 1,
    puntoDeVenta: 1,
    numeroDesde: 1,
    cae: CAE(15),
    documento: { codigo: 80, numero: CUIT_DEL_RECEPTOR_DE_PRUEBA },
    denominacion: "Cliente de Prueba 018",
    neto21: "1000.00",
    iva21: "210.00",
    netoTotal: "1000.00",
    totalIva: "210.00",
    total: "1210.00",
  },
  {
    nombre: "fecha inválida (31 de febrero)",
    fecha: "2026-02-31",
    codigoDeTipo: 6,
    puntoDeVenta: 1,
    numeroDesde: 16,
    cae: CAE(16),
    documento: { codigo: 96, numero: "30111230" },
    denominacion: "Cliente de Prueba 019",
    neto21: "1000.00",
    iva21: "210.00",
    netoTotal: "1000.00",
    totalIva: "210.00",
    total: "1210.00",
  },
  {
    nombre: "rango de números (Desde distinto de Hasta)",
    fecha: "2026-11-09",
    codigoDeTipo: 83,
    puntoDeVenta: 2,
    numeroDesde: 10,
    numeroHasta: 20,
    total: "5000.00",
  },
  {
    nombre: "moneda distinta de pesos",
    fecha: "2026-11-09",
    codigoDeTipo: 6,
    puntoDeVenta: 1,
    numeroDesde: 17,
    cae: CAE(17),
    documento: { codigo: 96, numero: "30111231" },
    denominacion: "Cliente de Prueba 020",
    moneda: "DOL",
    neto21: "1000.00",
    iva21: "210.00",
    netoTotal: "1000.00",
    totalIva: "210.00",
    total: "1210.00",
  },
  {
    nombre: "un punto de venta de otra sucursal",
    fecha: "2026-11-09",
    codigoDeTipo: 6,
    puntoDeVenta: 9,
    numeroDesde: 1,
    cae: CAE(18),
    documento: { codigo: 96, numero: "30111232" },
    denominacion: "Cliente de Prueba 021",
    neto21: "1000.00",
    iva21: "210.00",
    netoTotal: "1000.00",
    totalIva: "210.00",
    total: "1210.00",
  },
];

/** Los casos que el lector acepta (no van a «Con problemas»), por su `nombre`, y los que no, con su motivo. */
export const MOTIVO_ESPERADO: Readonly<Record<string, string>> = {
  "nota de crédito con importes negativos (signo no esperado)": "SIGNO_NO_ESPERADO",
  "tipo no soportado (82)": "TIPO_NO_SOPORTADO",
  "número repetido dentro del archivo (el de la primera factura A)": "REPETIDA_EN_EL_ARCHIVO",
  "fecha inválida (31 de febrero)": "FECHA_INVALIDA",
  "rango de números (Desde distinto de Hasta)": "RANGO_DE_NUMEROS",
  "moneda distinta de pesos": "MONEDA_DISTINTA_DE_PESOS",
};

const NOMBRE_DEL_TIPO: Readonly<Record<number, string>> = {
  1: "Factura A",
  3: "Nota de Crédito A",
  6: "Factura B",
  7: "Nota de Débito B",
  8: "Nota de Crédito B",
  81: "Tique Factura A",
  82: "Tique Factura B",
  83: "Tique",
  195: "Factura T",
};
const TEXTO_DEL_DOCUMENTO: Readonly<Record<number, string>> = {
  80: "CUIT",
  86: "CUIL",
  87: "CDI",
  96: "DNI",
  94: "Pasaporte",
  99: "Sin identificar",
};

type Campo = keyof CasoSintetico;
const IMPORTES: readonly Campo[] = [
  "neto0",
  "iva2_5",
  "neto2_5",
  "iva5",
  "neto5",
  "iva10_5",
  "neto10_5",
  "iva21",
  "neto21",
  "iva27",
  "neto27",
  "netoTotal",
  "noGravado",
  "exento",
  "otros",
  "totalIva",
  "total",
];

function celdasDelCaso(caso: CasoSintetico, formato: "CSV" | "EXCEL"): Map<string, string | null> {
  const dato = (campo: Campo): string => {
    const v = caso[campo];
    return typeof v === "string" ? v : "0.00";
  };
  const importe = (campo: Campo): string => {
    const v = dato(campo);
    return formato === "CSV" ? v.replace(".", ",") : v;
  };
  const [anio, mes, dia] = caso.fecha.split("-");
  const tipoSinRelleno =
    formato === "CSV"
      ? String(caso.codigoDeTipo)
      : `${caso.codigoDeTipo} - ${NOMBRE_DEL_TIPO[caso.codigoDeTipo] ?? "Desconocido"}`;
  const celdas = new Map<string, string | null>([
    ["fecha", formato === "CSV" ? caso.fecha : `${dia ?? ""}/${mes ?? ""}/${anio ?? ""}`],
    ["tipo", tipoSinRelleno],
    ["puntoDeVenta", String(caso.puntoDeVenta)],
    ["numeroDesde", String(caso.numeroDesde)],
    ["numeroHasta", String(caso.numeroHasta ?? caso.numeroDesde)],
    ["cae", caso.cae ?? null],
    [
      "tipoDeDocumento",
      caso.documento === undefined
        ? null
        : formato === "CSV"
          ? String(caso.documento.codigo)
          : (TEXTO_DEL_DOCUMENTO[caso.documento.codigo] ?? "?"),
    ],
    ["numeroDeDocumento", caso.documento?.numero ?? null],
    ["denominacion", caso.denominacion ?? null],
    ["tipoDeCambio", formato === "CSV" ? "1,00" : "1.00"],
    ["moneda", caso.moneda ?? "$"],
  ]);
  for (const campo of IMPORTES) celdas.set(campo, importe(campo));
  return celdas;
}

const POSICION_DE_CAMPO = [
  "fecha",
  "tipo",
  "puntoDeVenta",
  "numeroDesde",
  "numeroHasta",
  "cae",
  "tipoDeDocumento",
  "numeroDeDocumento",
  "denominacion",
  "tipoDeCambio",
  "moneda",
  "neto0",
  "iva2_5",
  "neto2_5",
  "iva5",
  "neto5",
  "iva10_5",
  "neto10_5",
  "iva21",
  "neto21",
  "iva27",
  "neto27",
  "netoTotal",
  "noGravado",
  "exento",
  "otros",
  "totalIva",
  "total",
] as const;

/** El CSV sintético (UTF-8, «;», coma decimal, fecha ISO). Un casillero de importe va entre comillas como lo hace ARCA con el texto. */
export function armarCsvSintetico(casos: readonly CasoSintetico[] = CASOS_SINTETICOS): Uint8Array {
  const lineas = [
    nombresDeColumnas("CSV")
      .map((n) => `"${n}"`)
      .join(";"),
  ];
  for (const caso of casos) {
    const celdas = celdasDelCaso(caso, "CSV");
    lineas.push(
      POSICION_DE_CAMPO.map((campo) => celdas.get(campo) ?? "")
        .map((v) => `"${v}"`)
        .join(";"),
    );
  }
  return new TextEncoder().encode(`${lineas.join("\r\n")}\r\n`);
}

/** La tabla de celdas del Excel sintético: fila 1 de título con el CUIT, fila 2 de encabezado y los casos. Los importes van como NÚMERO de celda (canónico) y el resto como texto, como ARCA. */
function armarFilasDelExcelSintetico(
  cuit: string = CUIT_DE_LA_EMPRESA_DE_PRUEBA,
  casos: readonly CasoSintetico[] = CASOS_SINTETICOS,
): readonly (readonly CeldaDePrueba[])[] {
  const filas: CeldaDePrueba[][] = [
    [`Mis Comprobantes Emitidos - CUIT ${cuit}`],
    [...nombresDeColumnas("EXCEL")],
  ];
  for (const caso of casos) {
    const celdas = celdasDelCaso(caso, "EXCEL");
    filas.push(
      POSICION_DE_CAMPO.map((campo): CeldaDePrueba => {
        const v = celdas.get(campo) ?? null;
        if (v === null) return null;
        return (IMPORTES as readonly string[]).includes(campo) ? { numero: v } : v;
      }),
    );
  }
  return filas;
}

export function armarExcelSintetico(
  cuit: string = CUIT_DE_LA_EMPRESA_DE_PRUEBA,
  casos: readonly CasoSintetico[] = CASOS_SINTETICOS,
): Uint8Array {
  return armarXlsxDePrueba(armarFilasDelExcelSintetico(cuit, casos));
}
