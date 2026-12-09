import { strToU8, zipSync } from "fflate";

/**
 * Arma un .xlsx MÍNIMO a mano para las pruebas del lector (CVC-7a): `fflate` (ya dependencia directa) escribe el ZIP y el resto es XML a mano, así cada prueba controla EXACTAMENTE lo que hay adentro (un título, números de celda, textos, una
 * fórmula, un DOCTYPE, una macro…) sin pasar por un escritor que lo «arregle». Solo para pruebas. Las celdas de texto van como cadenas compartidas, las de número como `<v>` canónico y `null` es una celda ausente.
 */
export type CeldaDePrueba = string | { numero: string } | { formula: string; valor: string } | null;

const escapar = (t: string): string =>
  t
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const columna = (i: number): string => {
  let n = i + 1;
  let s = "";
  while (n > 0) {
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

export type OpcionesDelXlsxDePrueba = Readonly<{
  /** Entradas extra del ZIP (nombre → contenido). */
  extras?: Readonly<Record<string, Uint8Array>>;
  /** Reemplaza el XML de la hoja entero (para probar un DOCTYPE o XML roto). */
  hojaCruda?: string;
  nombreDeLaHoja?: string;
}>;

export function armarXlsxDePrueba(
  filas: readonly (readonly CeldaDePrueba[])[],
  opciones: OpcionesDelXlsxDePrueba = {},
): Uint8Array {
  const cadenas: string[] = [];
  const indiceDe = (t: string): number => {
    const i = cadenas.indexOf(t);
    if (i >= 0) return i;
    cadenas.push(t);
    return cadenas.length - 1;
  };
  const filasXml = filas
    .map((fila, f) => {
      const celdas = fila
        .map((c, i) => {
          const ref = `${columna(i)}${f + 1}`;
          if (c === null) return "";
          if (typeof c === "string") return `<c r="${ref}" t="s"><v>${indiceDe(c)}</v></c>`;
          if ("numero" in c) return `<c r="${ref}"><v>${escapar(c.numero)}</v></c>`;
          return `<c r="${ref}"><f>${escapar(c.formula)}</f><v>${escapar(c.valor)}</v></c>`;
        })
        .join("");
      return `<row r="${f + 1}">${celdas}</row>`;
    })
    .join("");
  const hoja =
    opciones.hojaCruda ??
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${filasXml}</sheetData></worksheet>`;
  const compartidas = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${cadenas.length}" uniqueCount="${cadenas.length}">${cadenas
    .map((t) => `<si><t xml:space="preserve">${escapar(t)}</t></si>`)
    .join("")}</sst>`;
  const libro = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${escapar(opciones.nombreDeLaHoja ?? "Sheet1")}" sheetId="1" r:id="rId1"/></sheets></workbook>`;
  const relaciones = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`;
  const tipos = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/></Types>`;
  return zipSync(
    {
      "[Content_Types].xml": strToU8(tipos),
      "xl/workbook.xml": strToU8(libro),
      "xl/_rels/workbook.xml.rels": strToU8(relaciones),
      "xl/worksheets/sheet1.xml": strToU8(hoja),
      "xl/sharedStrings.xml": strToU8(compartidas),
      ...(opciones.extras ?? {}),
    },
    { level: 6, mtime: new Date(Date.UTC(2026, 0, 1)) },
  );
}
