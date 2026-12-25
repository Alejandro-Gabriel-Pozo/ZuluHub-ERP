import { inflateRawSync } from "node:zlib";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  TAMANO_MAXIMO_DE_ARCHIVO_EN_BYTES,
  TIPO_DE_CONTENIDO_DOCX,
} from "../../../puertos/almacen-de-archivos";
import { EXTENSION_POR_TIPO, nombreNormalizado, type TipoDeArchivo } from "./adjunto";

/**
 * LO QUE LLEGA ADJUNTO A UN CORREO (0280). Lo manda un tercero: ni el nombre ni el tipo declarado dicen qué es. El tipo sale del CONTENIDO (PDF, JPG, PNG o Word .docx sin macros; dueño, 25/12/2026) y lo demás se rechaza con un motivo cerrado, el mismo
 * que acepta la base. Funciones puras: sin reloj, azar ni red.
 *  · Un .docx es un paquete ZIP: se lee su índice y tiene que traer el documento de Word; con un proyecto de macros (o declarado como habilitado para macros) es `MACROS`; un índice que no se entiende es `DANADO` (nunca se acepta por las dudas).
 */
export type TipoRecibido = TipoDeArchivo | typeof TIPO_DE_CONTENIDO_DOCX;
export type MotivoDeRechazoDelAdjunto = "FORMATO" | "TAMANO" | "MACROS" | "DANADO" | "CUPO";
/** Cuántos adjuntos de un mismo correo se guardan; los demás quedan anotados como `CUPO`. */
export const MAXIMO_DE_ADJUNTOS_POR_CORREO = 20; // fuente-unica: ajeno — cuántos archivos de un correo de afuera se guardan, no el límite de ningún dato

const EMPIEZA_CON = (bytes: Uint8Array, firma: readonly number[]): boolean =>
  firma.every((b, i) => bytes[i] === b);
const FIRMA_PDF = [0x25, 0x50, 0x44, 0x46, 0x2d];
const FIRMA_JPG = [0xff, 0xd8, 0xff];
const FIRMA_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const FIRMA_ZIP = [0x50, 0x4b, 0x03, 0x04];

const FIN_DEL_INDICE = 0x06054b50;
const ENTRADA_DEL_INDICE = 0x02014b50;
const ENCABEZADO_LOCAL = 0x04034b50;
const LARGO_DEL_FIN = 22; // fuente-unica: ajeno — largo de un registro del formato ZIP, no de ningún dato
const LARGO_DE_ENTRADA = 46; // fuente-unica: ajeno — largo de un registro del formato ZIP, no de ningún dato
const LARGO_DE_LOCAL = 30; // fuente-unica: ajeno — largo de un registro del formato ZIP, no de ningún dato
const COMENTARIO_MAXIMO = 0xffff; // fuente-unica: ajeno — del formato ZIP
const MAXIMO_DE_ENTRADAS = 2000; // fuente-unica: ajeno — tope de entradas leídas de un ZIP de afuera
const MAXIMO_DE_LOS_TIPOS_DEL_PAQUETE = 1_048_576;
const SIN_COMPRESION = 0;
const DESINFLADO = 8;

type Entrada = Readonly<{ nombre: string; metodo: number; comprimido: number; en: number }>;

function entradasDelZip(b: Buffer): readonly Entrada[] | null {
  let fin = -1;
  const desde = Math.max(0, b.length - LARGO_DEL_FIN - COMENTARIO_MAXIMO);
  for (let i = b.length - LARGO_DEL_FIN; i >= desde; i--) {
    if (b.readUInt32LE(i) === FIN_DEL_INDICE) {
      fin = i;
      break;
    }
  }
  if (fin < 0) return null;
  const cantidad = b.readUInt16LE(fin + 10);
  let en = b.readUInt32LE(fin + 16);
  if (cantidad > MAXIMO_DE_ENTRADAS) return null;
  const entradas: Entrada[] = [];
  for (let i = 0; i < cantidad; i++) {
    if (en + LARGO_DE_ENTRADA > b.length || b.readUInt32LE(en) !== ENTRADA_DEL_INDICE) return null;
    const largoDelNombre = b.readUInt16LE(en + 28);
    const salto = largoDelNombre + b.readUInt16LE(en + 30) + b.readUInt16LE(en + 32);
    entradas.push({
      nombre: b.toString("utf8", en + LARGO_DE_ENTRADA, en + LARGO_DE_ENTRADA + largoDelNombre),
      metodo: b.readUInt16LE(en + 10),
      comprimido: b.readUInt32LE(en + 20),
      en: b.readUInt32LE(en + 42),
    });
    en += LARGO_DE_ENTRADA + salto;
  }
  return entradas;
}

function contenidoDe(b: Buffer, e: Entrada): string | null {
  if (e.en + LARGO_DE_LOCAL > b.length || b.readUInt32LE(e.en) !== ENCABEZADO_LOCAL) return null;
  const inicio = e.en + LARGO_DE_LOCAL + b.readUInt16LE(e.en + 26) + b.readUInt16LE(e.en + 28);
  if (inicio + e.comprimido > b.length) return null;
  const datos = b.subarray(inicio, inicio + e.comprimido);
  if (e.metodo === SIN_COMPRESION) return datos.toString("utf8");
  if (e.metodo !== DESINFLADO) return null;
  try {
    return inflateRawSync(datos, { maxOutputLength: MAXIMO_DE_LOS_TIPOS_DEL_PAQUETE }).toString(
      "utf8",
    );
  } catch {
    return null;
  }
}

function tipoDelPaquete(
  bytes: Uint8Array,
): Resultado<typeof TIPO_DE_CONTENIDO_DOCX, MotivoDeRechazoDelAdjunto> {
  const b = Buffer.from(bytes);
  const entradas = entradasDelZip(b);
  if (entradas === null) return err("DANADO");
  const nombres = entradas.map((e) => e.nombre.toLowerCase());
  if (nombres.some((n) => n.endsWith("vbaproject.bin") || n.includes("vbadata"))) {
    return err("MACROS");
  }
  const tipos = entradas.find((e) => e.nombre === "[Content_Types].xml");
  if (tipos === undefined || !nombres.includes("word/document.xml")) return err("FORMATO");
  const declarados = contenidoDe(b, tipos)?.toLowerCase();
  if (declarados === undefined) return err("DANADO");
  if (declarados.includes("macroenabled") || declarados.includes("vbaproject")) {
    return err("MACROS");
  }
  return ok(TIPO_DE_CONTENIDO_DOCX);
}

export function tipoDelContenido(
  bytes: Uint8Array,
): Resultado<TipoRecibido, MotivoDeRechazoDelAdjunto> {
  if (bytes.length === 0) return err("DANADO");
  if (bytes.length > TAMANO_MAXIMO_DE_ARCHIVO_EN_BYTES) return err("TAMANO");
  if (EMPIEZA_CON(bytes, FIRMA_PDF)) return ok("application/pdf");
  if (EMPIEZA_CON(bytes, FIRMA_JPG)) return ok("image/jpeg");
  if (EMPIEZA_CON(bytes, FIRMA_PNG)) return ok("image/png");
  if (EMPIEZA_CON(bytes, FIRMA_ZIP)) return tipoDelPaquete(bytes);
  return err("FORMATO");
}

/** El nombre para mostrar de un adjunto recibido. Es solo un dato para leer: la extensión no decide nada. */
export function nombreDelAdjuntoRecibido(nombre: string | null, tipo: TipoRecibido | null): string {
  const extension =
    tipo === null ? null : tipo === TIPO_DE_CONTENIDO_DOCX ? "docx" : EXTENSION_POR_TIPO[tipo];
  return nombreNormalizado(nombre ?? "", extension === null ? "Archivo" : `Archivo.${extension}`);
}

/** De dónde vino: la respuesta a un pedido, o un correo que llegó sin pedido. */
export type OrigenDeAdjunto = Readonly<{ tipo: "RESPUESTA" | "SIN_PEDIDO"; id: string }>;

/** La clave del objeto: empresa, respuesta y contenido (la base lo exige). Bajar dos veces lo mismo cae en el mismo objeto. */
export const claveDelAdjuntoRecibido = (
  empresa: string,
  respuesta: string,
  huella: string,
): string => `recibidos/${empresa}/${respuesta}/${huella}`;
