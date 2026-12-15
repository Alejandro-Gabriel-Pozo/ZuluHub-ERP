import { strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { armarXlsxDePrueba } from "../../../test/utilidades/xlsx-de-prueba";
import {
  BYTES_DESCOMPRIMIDOS_MAXIMOS,
  ENTRADAS_MAXIMAS,
  leerXlsx,
  type OpcionesDelLectorDeXlsx,
} from "./lector-de-xlsx";

const OPCIONES: OpcionesDelLectorDeXlsx = {
  bytesMaximos: 10 * 1024 * 1024,
  filasMaximas: 100,
  columnasMaximas: 10,
  largoMaximoDeCelda: 50,
};

function leer(bytes: Uint8Array, opciones: OpcionesDelLectorDeXlsx = OPCIONES) {
  return leerXlsx(bytes, opciones);
}
function ok(bytes: Uint8Array, opciones?: OpcionesDelLectorDeXlsx) {
  const r = leer(bytes, opciones);
  if (!r.ok) throw new Error(`se esperaba leer: ${r.error}`);
  return r.valor;
}
const falla = (bytes: Uint8Array, opciones?: OpcionesDelLectorDeXlsx) => {
  const r = leer(bytes, opciones);
  return r.ok ? "LEYO" : r.error;
};

/** Cambia el tamaño sin comprimir que DECLARA una entrada (en su encabezado local y en el del directorio central) sin tocar sus bytes. */
function mentirElTamano(zip: Uint8Array, nombre: string, declarado: number): Uint8Array {
  const copia = new Uint8Array(zip);
  const vista = new DataView(copia.buffer);
  const buscado = strToU8(nombre);
  for (let i = 0; i + 30 + buscado.length < copia.length; i += 1) {
    const esLocal = vista.getUint32(i, true) === 0x04034b50;
    const esCentral = vista.getUint32(i, true) === 0x02014b50;
    if (!esLocal && !esCentral) continue;
    const inicioDelNombre = i + (esLocal ? 30 : 46);
    if (buscado.every((b, k) => copia[inicioDelNombre + k] === b)) {
      vista.setUint32(i + (esLocal ? 22 : 24), declarado, true);
    }
  }
  return copia;
}

describe("el lector del .xlsx: lo que sí lee", () => {
  it("devuelve la primera hoja como tabla de texto, con las celdas vacías en null", () => {
    const xlsx = armarXlsxDePrueba([["Título"], ["a", null, "c"], ["x", { numero: "1210.50" }]]);
    expect(ok(xlsx)).toEqual([["Título"], ["a", null, "c"], ["x", "1210.50"]]);
  });

  it("una fórmula NO se evalúa ni se lee: queda el valor que el archivo ya traía", () => {
    const xlsx = armarXlsxDePrueba([[{ formula: 'HYPERLINK("http://x","y")', valor: "123.45" }]]);
    expect(ok(xlsx)).toEqual([["123.45"]]);
  });

  it("conserva las filas vacías del medio (la cuenta de filas del archivo no se corre)", () => {
    const hoja =
      '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>a</t></is></c></row><row r="4"><c r="B4" t="inlineStr"><is><t>b</t></is></c></row></sheetData></worksheet>';
    expect(ok(armarXlsxDePrueba([], { hojaCruda: hoja }))).toEqual([["a"], [], [], [null, "b"]]);
  });

  it("lee la PRIMERA hoja según el libro aunque no se llame Sheet1", () => {
    expect(ok(armarXlsxDePrueba([["z"]], { nombreDeLaHoja: "Comprobantes" }))).toEqual([["z"]]);
  });
});

describe("el lector del .xlsx: lo que rechaza (archivo no confiable)", () => {
  it("lo que no es un ZIP (por su contenido, no por la extensión), vacío o más grande que el tope", () => {
    expect(falla(new TextEncoder().encode("a;b;c\n1;2;3"))).toBe("FORMATO_NO_RECONOCIDO");
    expect(falla(new Uint8Array(0))).toBe("ARCHIVO_VACIO");
    const xlsx = armarXlsxDePrueba([["a"]]);
    expect(falla(xlsx, { ...OPCIONES, bytesMaximos: xlsx.byteLength - 1 })).toBe(
      "ARCHIVO_DEMASIADO_GRANDE",
    );
    expect(leer(xlsx, { ...OPCIONES, bytesMaximos: xlsx.byteLength }).ok).toBe(true);
  });

  it("un ZIP cortado a la mitad o con basura no se lee a medias", () => {
    const xlsx = armarXlsxDePrueba([["a", "b"]]);
    expect(falla(xlsx.subarray(0, Math.floor(xlsx.byteLength / 2)))).not.toBe("LEYO");
    expect(falla(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5]))).not.toBe("LEYO");
  });

  it("BOMBA DE ZIP que DECLARA demasiado: se rechaza antes de inflarla", () => {
    const armado = armarXlsxDePrueba([["a"]]);
    expect(falla(mentirElTamano(armado, "xl/workbook.xml", BYTES_DESCOMPRIMIDOS_MAXIMOS + 1))).toBe(
      "ARCHIVO_MALICIOSO",
    );
  });

  it("BOMBA DE ZIP que declara POCO e infla MUCHO: se corta por lo real inflado", () => {
    const relleno = new Uint8Array(BYTES_DESCOMPRIMIDOS_MAXIMOS + 4 * 1024 * 1024); // ceros: comprime casi a nada
    const xlsx = armarXlsxDePrueba([["a"]], { extras: { "xl/sharedStrings.xml": relleno } });
    // Se dice que la hoja de cadenas pesa 10 bytes, pero infla a más del tope.
    const mentiroso = mentirElTamano(xlsx, "xl/sharedStrings.xml", 10);
    expect(xlsx.byteLength).toBeLessThan(1_000_000);
    const inicio = Date.now();
    expect(falla(mentiroso)).toBe("ARCHIVO_MALICIOSO");
    expect(Date.now() - inicio).toBeLessThan(5000);
  });

  it("demasiadas entradas en el ZIP", () => {
    const extras: Record<string, Uint8Array> = {};
    for (let i = 0; i < ENTRADAS_MAXIMAS; i += 1) extras[`xl/extra${i}.xml`] = strToU8("<x/>");
    expect(falla(armarXlsxDePrueba([["a"]], { extras }))).toBe("ARCHIVO_MALICIOSO");
  });

  it("una macro (vbaProject) se rechaza y nunca se ejecuta nada", () => {
    const xlsx = armarXlsxDePrueba([["a"]], { extras: { "xl/vbaProject.bin": strToU8("MZ…") } });
    expect(falla(xlsx)).toBe("XLSX_NO_SOPORTADO");
  });

  it("XML con DOCTYPE o ENTITY (bomba de entidades, entidad externa) se rechaza antes de leerlo", () => {
    const bombaDeEntidades =
      '<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">]><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>&lol2;</t></is></c></row></sheetData></worksheet>';
    expect(falla(armarXlsxDePrueba([], { hojaCruda: bombaDeEntidades }))).toBe(
      "FORMATO_NO_RECONOCIDO",
    );
    const externa =
      '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>&e;</t></is></c></row></sheetData></worksheet>';
    expect(falla(armarXlsxDePrueba([], { hojaCruda: externa }))).toBe("FORMATO_NO_RECONOCIDO");
  });

  it("una entidad suelta no se expande (sin DOCTYPE): queda como texto", () => {
    const hoja =
      '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>a &amp; b</t></is></c></row></sheetData></worksheet>';
    expect(ok(armarXlsxDePrueba([], { hojaCruda: hoja }))).toEqual([["a &amp; b"]]);
  });

  it("XML mal formado no se lee a medias", () => {
    expect(falla(armarXlsxDePrueba([], { hojaCruda: '<worksheet><sheetData><row r="1">' }))).toBe(
      "FORMATO_NO_RECONOCIDO",
    );
  });

  it("los límites de filas, columnas y celda rechazan el archivo entero, justo pasado el borde", () => {
    const filas = (n: number) => Array.from({ length: n }, () => ["a"]);
    expect(leer(armarXlsxDePrueba(filas(100))).ok).toBe(true);
    expect(falla(armarXlsxDePrueba(filas(101)))).toBe("FILAS_DE_MAS");
    const columnas = (n: number) => [Array.from({ length: n }, () => "a")];
    expect(leer(armarXlsxDePrueba(columnas(10))).ok).toBe(true);
    expect(falla(armarXlsxDePrueba(columnas(11)))).toBe("COLUMNAS_DE_MAS");
    expect(leer(armarXlsxDePrueba([["x".repeat(50)]])).ok).toBe(true);
    expect(falla(armarXlsxDePrueba([["x".repeat(51)]]))).toBe("CELDA_DEMASIADO_LARGA");
  });

  it("una fila declarada muy abajo no arma una tabla gigante", () => {
    const hoja =
      '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1048576"><c r="A1048576" t="inlineStr"><is><t>a</t></is></c></row></sheetData></worksheet>';
    expect(falla(armarXlsxDePrueba([], { hojaCruda: hoja }))).toBe("FILAS_DE_MAS");
  });

  it("una referencia de celda rara o filas fuera de orden se rechazan", () => {
    const hoja = (filas: string) =>
      `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${filas}</sheetData></worksheet>`;
    const celda = (r: string) => `<c r="${r}" t="inlineStr"><is><t>a</t></is></c>`;
    expect(
      falla(armarXlsxDePrueba([], { hojaCruda: hoja(`<row r="1">${celda("11")}</row>`) })),
    ).toBe("FORMATO_NO_RECONOCIDO");
    expect(
      falla(
        armarXlsxDePrueba([], {
          hojaCruda: hoja(`<row r="3">${celda("A3")}</row><row r="2">${celda("A2")}</row>`),
        }),
      ),
    ).toBe("FORMATO_NO_RECONOCIDO");
  });
});
