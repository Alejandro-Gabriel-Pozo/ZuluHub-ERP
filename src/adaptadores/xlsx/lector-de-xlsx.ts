import { Unzip, UnzipInflate, type UnzipFile } from "fflate";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { err, ok, type Resultado } from "../../primitivas/resultado/resultado";

/**
 * El LECTOR de un .xlsx (CVC-7a; plan aprobado por Padre el 09/12/2026): del ZIP a una tabla de celdas de TEXTO de la primera hoja, y nada más (qué columna es qué, los importes y las fechas los decide el módulo que la
 * consume). El archivo viene de afuera y se trata como NO CONFIABLE; cada defensa tiene su prueba con el ataque inyectado (`lector-de-xlsx.test.ts`):
 *  - tamaño: más de `bytesMaximos` se rechaza sin abrirlo; el tipo se decide por el CONTENIDO (firma ZIP), no por la extensión;
 *  - ZIP: a lo sumo `ENTRADAS_MAXIMAS` entradas; solo se descomprimen workbook, sus relaciones, la primera hoja y las cadenas compartidas (el resto no se toca); la descompresión es EN FLUJO y se corta en cuanto lo REAL
 *    inflado pasa `BYTES_DESCOMPRIMIDOS_MAXIMOS` (una «bomba de ZIP» que declara poco e infla mucho no llega a ocupar memoria), y una entrada que DECLARA más de lo permitido se rechaza antes de inflarla;
 *  - macros: un `.xlsm` o cualquier `vbaProject` se rechaza (`XLSX_NO_SOPORTADO`): nunca se ejecuta nada;
 *  - fórmulas: no se evalúan; se lee el valor que el archivo ya trae guardado (`<v>`) y se ignora `<f>`;
 *  - XML: sin entidades (`processEntities: false`), y un `<!DOCTYPE` o `<!ENTITY` se rechaza antes de leerlo (ni «billion laughs» ni entidades externas); se valida bien formado antes de leerlo;
 *  - forma: filas, columnas y largo de celda con tope; una fila o columna fuera de tope rechaza el archivo entero, no se trunca.
 * Previene: un archivo de «Mis Comprobantes» armado para agotar la memoria, leer archivos del servidor por entidad externa o ejecutar una macro. La política de qué es una tabla válida es del módulo; esto solo abre el archivo.
 */

export const ENTRADAS_MAXIMAS = 25;
export const BYTES_DESCOMPRIMIDOS_MAXIMOS = 64 * 1024 * 1024;

export type OpcionesDelLectorDeXlsx = Readonly<{
  bytesMaximos: number;
  /** Filas de la hoja que se aceptan (título y encabezado incluidos). */
  filasMaximas: number;
  columnasMaximas: number;
  largoMaximoDeCelda: number;
}>;

export type CodigoDeErrorDeXlsx =
  | "ARCHIVO_VACIO"
  | "ARCHIVO_DEMASIADO_GRANDE"
  | "FORMATO_NO_RECONOCIDO"
  | "ARCHIVO_MALICIOSO"
  | "XLSX_NO_SOPORTADO"
  | "FILAS_DE_MAS"
  | "COLUMNAS_DE_MAS"
  | "CELDA_DEMASIADO_LARGA";

export type TablaDeXlsx = readonly (readonly (string | null)[])[];

const FIRMA_ZIP = [0x50, 0x4b, 0x03, 0x04] as const;
const DOCTYPE_O_ENTIDAD = /<!(?:DOCTYPE|ENTITY)/i;
const DE_UN_SOLO_ARCHIVO = new Set(["xl/workbook.xml", "xl/_rels/workbook.xml.rels"]);

type Nodo = { [clave: string]: unknown };

const lector = new XMLParser({
  processEntities: false,
  htmlEntities: false,
  parseTagValue: false,
  parseAttributeValue: false,
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: true,
  trimValues: true,
  isArray: (nombre) => ["row", "c", "si", "r", "sheet", "Relationship"].includes(nombre),
});

function leerXml(bytes: Uint8Array): Nodo | null {
  const texto = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  if (DOCTYPE_O_ENTIDAD.test(texto)) return null;
  if (XMLValidator.validate(texto) !== true) return null;
  try {
    const raiz: unknown = lector.parse(texto);
    return typeof raiz === "object" && raiz !== null ? (raiz as Nodo) : null;
  } catch {
    return null;
  }
}

const comoNodo = (v: unknown): Nodo | null =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Nodo) : null;
const comoLista = (v: unknown): readonly unknown[] =>
  v === undefined ? [] : Array.isArray(v) ? v : [v];

/** El texto de un nodo `<t>`/`<v>`: una cadena, o un objeto con `#text` (cuando trae atributos como `xml:space`). */
function textoDe(v: unknown): string {
  if (typeof v === "string") return v;
  const nodo = comoNodo(v);
  const dentro = nodo?.["#text"];
  return typeof dentro === "string" ? dentro : "";
}

type Extraccion = Resultado<ReadonlyMap<string, Uint8Array>, CodigoDeErrorDeXlsx>;

/** Cuánto se le da al descompresor por vez: con la razón máxima de DEFLATE (≈ 1032 a 1) un trozo de 4 KB infla a lo sumo ~4 MB, así que el tope se mira antes de que algo grande ocupe memoria. */
const TROZO_DE_ENTRADA = 4096;

/** Descomprime en flujo SOLO las entradas que pide `quiero`, cortando al pasar el tope de lo real inflado. */
function extraer(bytes: Uint8Array, quiero: (nombre: string) => boolean): Extraccion {
  const pendientes = new Map<string, Uint8Array[]>();
  let falla: CodigoDeErrorDeXlsx | null = null;
  let entradas = 0;
  let inflados = 0;
  const unzip = new Unzip();
  unzip.register(UnzipInflate);
  unzip.onfile = (archivo: UnzipFile) => {
    if (falla !== null) return;
    entradas += 1;
    if (entradas > ENTRADAS_MAXIMAS) {
      falla = "ARCHIVO_MALICIOSO";
      return;
    }
    if (/(^|\/)vbaProject/i.test(archivo.name)) {
      falla = "XLSX_NO_SOPORTADO";
      return;
    }
    if (!quiero(archivo.name)) return;
    if (
      (archivo.originalSize ?? 0) > BYTES_DESCOMPRIMIDOS_MAXIMOS ||
      pendientes.has(archivo.name)
    ) {
      falla = "ARCHIVO_MALICIOSO";
      return;
    }
    const trozos: Uint8Array[] = [];
    pendientes.set(archivo.name, trozos);
    archivo.ondata = (error, trozo) => {
      if (falla !== null) return;
      if (error !== null) {
        falla = "ARCHIVO_MALICIOSO";
        return;
      }
      inflados += trozo.byteLength;
      if (inflados > BYTES_DESCOMPRIMIDOS_MAXIMOS) {
        falla = "ARCHIVO_MALICIOSO";
        trozos.length = 0;
        return;
      }
      trozos.push(trozo);
    };
    try {
      archivo.start();
    } catch {
      falla = "ARCHIVO_MALICIOSO";
    }
  };
  try {
    for (let desde = 0; desde < bytes.byteLength && falla === null; desde += TROZO_DE_ENTRADA) {
      const hasta = Math.min(desde + TROZO_DE_ENTRADA, bytes.byteLength);
      unzip.push(bytes.subarray(desde, hasta), hasta === bytes.byteLength);
    }
  } catch {
    return err(falla ?? "FORMATO_NO_RECONOCIDO");
  }
  if (falla !== null) return err(falla);
  const salida = new Map<string, Uint8Array>();
  for (const [nombre, trozos] of pendientes) {
    const junto = new Uint8Array(trozos.reduce((n, t) => n + t.byteLength, 0));
    let posicion = 0;
    for (const trozo of trozos) {
      junto.set(trozo, posicion);
      posicion += trozo.byteLength;
    }
    salida.set(nombre, junto);
  }
  return ok(salida);
}

/** La ruta (dentro del ZIP) de la PRIMERA hoja del libro, según `workbook.xml` y sus relaciones. */
function rutaDeLaPrimeraHoja(libro: Uint8Array, relaciones: Uint8Array): string | null {
  const wb = leerXml(libro);
  const rels = leerXml(relaciones);
  if (wb === null || rels === null) return null;
  const hojas = comoLista(comoNodo(comoNodo(wb["workbook"])?.["sheets"])?.["sheet"]);
  const idDeLaHoja = comoNodo(hojas[0])?.["@_id"];
  if (typeof idDeLaHoja !== "string") return null;
  const destinos = comoLista(comoNodo(rels["Relationships"])?.["Relationship"]);
  for (const destino of destinos) {
    const d = comoNodo(destino);
    if (d?.["@_Id"] !== idDeLaHoja) continue;
    const objetivo = d["@_Target"];
    if (typeof objetivo !== "string" || objetivo.includes("..") || objetivo.startsWith("http")) {
      return null;
    }
    return objetivo.startsWith("/") ? objetivo.slice(1) : `xl/${objetivo}`;
  }
  return null;
}

function cadenasCompartidas(bytes: Uint8Array | undefined): readonly string[] | null {
  if (bytes === undefined) return [];
  const raiz = leerXml(bytes);
  if (raiz === null) return null;
  const lista = comoLista(comoNodo(raiz["sst"])?.["si"]);
  return lista.map((si) => {
    const nodo = comoNodo(si);
    if (nodo === null) return "";
    if (nodo["t"] !== undefined) return textoDe(nodo["t"]);
    return comoLista(nodo["r"])
      .map((r) => textoDe(comoNodo(r)?.["t"]))
      .join("");
  });
}

/** La posición (0 = A) de la columna de una referencia como `AB12`, o `null`. */
function columnaDe(referencia: string): number | null {
  const m = /^([A-Z]{1,3})\d+$/.exec(referencia);
  if (m === null) return null;
  let n = 0;
  for (const letra of m[1] ?? "") n = n * 26 + (letra.charCodeAt(0) - 64);
  return n - 1;
}

export function leerXlsx(
  bytes: Uint8Array,
  opciones: OpcionesDelLectorDeXlsx,
): Resultado<TablaDeXlsx, CodigoDeErrorDeXlsx> {
  if (bytes.byteLength === 0) return err("ARCHIVO_VACIO");
  if (bytes.byteLength > opciones.bytesMaximos) return err("ARCHIVO_DEMASIADO_GRANDE");
  if (!FIRMA_ZIP.every((b, i) => bytes[i] === b)) return err("FORMATO_NO_RECONOCIDO");

  const primera = extraer(bytes, (nombre) => DE_UN_SOLO_ARCHIVO.has(nombre));
  if (!primera.ok) return primera;
  const libro = primera.valor.get("xl/workbook.xml");
  const relaciones = primera.valor.get("xl/_rels/workbook.xml.rels");
  if (libro === undefined || relaciones === undefined) return err("FORMATO_NO_RECONOCIDO");
  const rutaDeLaHoja = rutaDeLaPrimeraHoja(libro, relaciones);
  if (rutaDeLaHoja === null) return err("FORMATO_NO_RECONOCIDO");

  const segunda = extraer(
    bytes,
    (nombre) => nombre === rutaDeLaHoja || nombre === "xl/sharedStrings.xml",
  );
  if (!segunda.ok) return segunda;
  const hoja = segunda.valor.get(rutaDeLaHoja);
  if (hoja === undefined) return err("FORMATO_NO_RECONOCIDO");
  const cadenas = cadenasCompartidas(segunda.valor.get("xl/sharedStrings.xml"));
  const raiz = leerXml(hoja);
  if (cadenas === null || raiz === null) return err("FORMATO_NO_RECONOCIDO");

  const filasDeLaHoja = comoLista(comoNodo(comoNodo(raiz["worksheet"])?.["sheetData"])?.["row"]);
  const tabla: (string | null)[][] = [];
  let siguiente = 0;
  for (const filaXml of filasDeLaHoja) {
    const nodo = comoNodo(filaXml);
    if (nodo === null) continue;
    const declarada = nodo["@_r"];
    const indice =
      typeof declarada === "string" && /^[1-9]\d*$/.test(declarada)
        ? Math.min(Number(declarada), opciones.filasMaximas + 1) - 1
        : siguiente;
    if (indice < siguiente) return err("FORMATO_NO_RECONOCIDO");
    const celdas: (string | null)[] = [];
    let sinReferencia = 0;
    for (const celdaXml of comoLista(nodo["c"])) {
      const c = comoNodo(celdaXml);
      if (c === null) continue;
      const referencia = c["@_r"];
      const columna = typeof referencia === "string" ? columnaDe(referencia) : sinReferencia;
      if (columna === null) return err("FORMATO_NO_RECONOCIDO");
      sinReferencia = columna + 1;
      const tipo = typeof c["@_t"] === "string" ? c["@_t"] : "n";
      let texto: string | null;
      if (tipo === "s") {
        const posicion = textoDe(c["v"]);
        texto = /^\d+$/.test(posicion) ? (cadenas[Number(posicion)] ?? null) : null;
      } else if (tipo === "inlineStr") {
        const dentro = comoNodo(c["is"]);
        texto = dentro === null ? null : textoDe(dentro["t"]);
      } else if (tipo === "e") {
        texto = null;
      } else {
        texto = textoDe(c["v"]);
      }
      if (texto === "") texto = null;
      if (texto === null) continue;
      if (texto.length > opciones.largoMaximoDeCelda) return err("CELDA_DEMASIADO_LARGA");
      if (columna >= opciones.columnasMaximas) return err("COLUMNAS_DE_MAS");
      while (celdas.length < columna) celdas.push(null);
      celdas[columna] = texto;
    }
    if (celdas.length > 0 && indice >= opciones.filasMaximas) return err("FILAS_DE_MAS");
    if (indice >= opciones.filasMaximas) continue;
    while (tabla.length < indice) tabla.push([]);
    tabla.push(celdas);
    siguiente = indice + 1;
  }
  while (tabla.length > 0 && (tabla[tabla.length - 1] ?? []).every((c) => c === null)) tabla.pop();
  if (tabla.length === 0) return err("ARCHIVO_VACIO");
  return ok(tabla);
}
