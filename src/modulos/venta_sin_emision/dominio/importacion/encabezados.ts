import type { FormatoDeArchivo } from "./valores-de-arca";

/**
 * Los encabezados EXACTOS de cada formato del reporte «Mis Comprobantes Emitidos» de ARCA (brief PR-CVC-7 §3b; los pasó Padre el 09/12/2026, solo los nombres). Los dos formatos tienen 28 columnas y NO se llaman igual:
 * el CSV dice «Fecha de Emisión» y el Excel «Fecha». El archivo se acepta si y solo si el CONJUNTO de nombres de su fila de encabezado es el de su formato (el orden es libre; los nombres, no); si no, se rechaza entero y se dice
 * qué columnas faltan y cuáles sobran. No hay «parecido»: ni mayúsculas, ni acentos de menos. Previene: un archivo de otro reporte (o de otra versión) que se lee corrido una columna y carga importes en el campo equivocado.
 * Chequeo: `encabezados.test.ts` y `interpretar-tabla.test.ts` (faltan, sobran, repetida, orden libre).
 */
export type CampoDelArchivo =
  | "fecha"
  | "tipo"
  | "puntoDeVenta"
  | "numeroDesde"
  | "numeroHasta"
  | "cae"
  | "tipoDeDocumento"
  | "numeroDeDocumento"
  | "denominacion"
  | "tipoDeCambio"
  | "moneda"
  | "neto0"
  | "iva2_5"
  | "neto2_5"
  | "iva5"
  | "neto5"
  | "iva10_5"
  | "neto10_5"
  | "iva21"
  | "neto21"
  | "iva27"
  | "neto27"
  | "netoGravadoTotal"
  | "noGravado"
  | "exento"
  | "otrosTributos"
  | "totalIva"
  | "total";

type Columna = readonly [campo: CampoDelArchivo, csv: string, excel: string];

const COLUMNAS: readonly Columna[] = [
  ["fecha", "Fecha de Emisión", "Fecha"],
  ["tipo", "Tipo de Comprobante", "Tipo"],
  ["puntoDeVenta", "Punto de Venta", "Punto de Venta"],
  ["numeroDesde", "Número Desde", "Número Desde"],
  ["numeroHasta", "Número Hasta", "Número Hasta"],
  ["cae", "Cód. Autorización", "Cód. Autorización"],
  ["tipoDeDocumento", "Tipo Doc. Receptor", "Tipo Doc. Receptor"],
  ["numeroDeDocumento", "Nro. Doc. Receptor", "Nro. Doc. Receptor"],
  ["denominacion", "Denominación Receptor", "Denominación Receptor"],
  ["tipoDeCambio", "Tipo Cambio", "Tipo Cambio"],
  ["moneda", "Moneda", "Moneda"],
  ["neto0", "Imp. Neto Gravado IVA 0%", "Neto Grav. IVA 0%"],
  ["iva2_5", "IVA 2,5%", "IVA 2,5%"],
  ["neto2_5", "Imp. Neto Gravado IVA 2,5%", "Neto Grav. IVA 2,5%"],
  ["iva5", "IVA 5%", "IVA 5%"],
  ["neto5", "Imp. Neto Gravado IVA 5%", "Neto Grav. IVA 5%"],
  ["iva10_5", "IVA 10,5%", "IVA 10,5%"],
  ["neto10_5", "Imp. Neto Gravado IVA 10,5%", "Neto Grav. IVA 10,5%"],
  ["iva21", "IVA 21%", "IVA 21%"],
  ["neto21", "Imp. Neto Gravado IVA 21%", "Neto Grav. IVA 21%"],
  ["iva27", "IVA 27%", "IVA 27%"],
  ["neto27", "Imp. Neto Gravado IVA 27%", "Neto Grav. IVA 27%"],
  ["netoGravadoTotal", "Imp. Neto Gravado Total", "Neto Gravado Total"],
  ["noGravado", "Imp. Neto No Gravado", "Neto No Gravado"],
  ["exento", "Imp. Op. Exentas", "Op. Exentas"],
  ["otrosTributos", "Otros Tributos", "Otros Tributos"],
  ["totalIva", "Total IVA", "Total IVA"],
  ["total", "Imp. Total", "Imp. Total"],
];

/** El nombre de una columna como se compara: sin espacios en las puntas ni invisibles de borde; la forma Unicode compuesta (un «ó» en dos piezas es el mismo «ó»). Nada más: ni mayúsculas ni acentos se perdonan. */
export function nombreDeColumna(texto: string): string {
  return texto.normalize("NFC").replace(/^[\s\u200b\ufeff]+|[\s\u200b\ufeff]+$/g, "");
}

export function nombresDeColumnas(formato: FormatoDeArchivo): readonly string[] {
  return COLUMNAS.map(([, csv, excel]) => (formato === "CSV" ? csv : excel));
}

export type ComparacionDeEncabezado = Readonly<
  | { coincide: true; posicionPorCampo: ReadonlyMap<CampoDelArchivo, number> }
  | { coincide: false; faltan: readonly string[]; sobran: readonly string[] }
>;

/** Compara la fila de encabezado de un archivo con el conjunto exacto de su formato. Una columna repetida o vacía SOBRA. El resultado dice en qué posición está cada campo (el orden es libre). */
export function compararEncabezado(
  fila: readonly (string | null)[],
  formato: FormatoDeArchivo,
): ComparacionDeEncabezado {
  const esperados = new Map<string, CampoDelArchivo>(
    COLUMNAS.map(([campo, csv, excel]) => [formato === "CSV" ? csv : excel, campo]),
  );
  const posicionPorCampo = new Map<CampoDelArchivo, number>();
  const sobran: string[] = [];
  fila.forEach((celda, posicion) => {
    const nombre = celda === null ? "" : nombreDeColumna(celda);
    const campo = esperados.get(nombre);
    if (campo === undefined || posicionPorCampo.has(campo)) {
      sobran.push(nombre);
    } else {
      posicionPorCampo.set(campo, posicion);
    }
  });
  const faltan = [...esperados].filter(([, campo]) => !posicionPorCampo.has(campo)).map(([n]) => n);
  if (faltan.length === 0 && sobran.length === 0) return { coincide: true, posicionPorCampo };
  return { coincide: false, faltan, sobran };
}
