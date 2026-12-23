import { err, ok, type Resultado } from "../../primitivas/resultado/resultado";
import { analizarJpeg } from "./cabeceras-jpeg";
import type { ErrorDeCabecera } from "./tipos-de-cabecera";

/**
 * El logo JPEG que se embebe en el PDF de la factura (DEC-FIS-054). Reconstruye el JPEG con una LISTA DE PERMITIDOS de segmentos y descarta todo lo demás, sin decodificar ni recomprimir:
 *  - Se copian: tablas de cuantización (DB), SOF0 (base secuencial, 8 bits), tablas de Huffman (C4), intervalo de reinicio (DD) y cada escaneo (DA) con sus datos, más el SOI y el EOI.
 *  - Se descartan: APP0 a APP15 (JFIF y su miniatura, EXIF, XMP, perfil ICC, Photoshop/IPTC, Adobe) y los comentarios (FE): lo que puede cargar ubicación, autor o miniaturas no llega al PDF. A diferencia de `quitarMetadatos`
 *    (fotos de la carta: solo EXIF/XMP/IPTC y deja el perfil de color), acá se saca TODO lo que no sea imagen.
 *  - Se rechazan: progresivo (SOF2), cualquier otro SOF, componentes que no sean 1 (gris) o 3 (YCbCr; CMYK/YCCK no), cualquier otro marcador (DNL, DHP, EXP, JPGn, TEM…) y lados fuera de 1 a `ladoMaximo`.
 * Es total (nunca lanza): lo que devuelve es un arreglo nuevo, no más largo que la entrada, y volver a pasarlo da lo mismo. Cierra por el lado seguro: ante cualquier duda, error y el PDF sale sin logo.
 * Chequeo: `jpeg-para-pdf.test.ts` (una violación inyectada por cada segmento y cada rechazo).
 */

export type ErrorDeJpegParaPdf = ErrorDeCabecera | "JPEG_NO_PERMITIDO";

const DQT = 0xdb;
const SOF0 = 0xc0;
const DHT = 0xc4;
const DRI = 0xdd;
const SOS = 0xda;
const EOI = 0xd9;
const COPIADOS: ReadonlySet<number> = new Set([DQT, SOF0, DHT, DRI, SOS, EOI]);
const esApp = (marcador: number): boolean => marcador >= 0xe0 && marcador <= 0xef;
const COMENTARIO = 0xfe;
/** Los componentes que `DCTDecode` del PDF y pdfkit embeben sin conversión: gris (1) o YCbCr (3). */
const COMPONENTES_ADMITIDOS: readonly number[] = [1, 3];

export function jpegParaPdf(
  bytes: Uint8Array,
  ladoMaximo: number,
): Resultado<Uint8Array, ErrorDeJpegParaPdf> {
  const analisis = analizarJpeg(bytes);
  if (!analisis.ok) return analisis;
  const { cabecera, segmentos } = analisis.valor;
  if (cabecera.ancho > ladoMaximo || cabecera.alto > ladoMaximo) return err("JPEG_NO_PERMITIDO");

  const partes: Uint8Array[] = [bytes.subarray(0, 2)]; // SOI
  let escaneos = 0;
  for (const { marcador, inicio, fin } of segmentos) {
    if (esApp(marcador) || marcador === COMENTARIO) continue;
    if (!COPIADOS.has(marcador)) return err("JPEG_NO_PERMITIDO");
    if (marcador === SOF0) {
      const componentes = bytes[inicio + 9];
      if (componentes === undefined || !COMPONENTES_ADMITIDOS.includes(componentes)) {
        return err("JPEG_NO_PERMITIDO");
      }
    }
    if (marcador === SOS) escaneos += 1;
    partes.push(bytes.subarray(inicio, fin));
  }
  // `analizarJpeg` ya garantiza un único SOF y un escaneo como mínimo; el SOF progresivo (C2) y los demás no están en la lista y cayeron arriba.
  if (escaneos === 0) return err("JPEG_NO_PERMITIDO");

  const salida = new Uint8Array(partes.reduce((total, parte) => total + parte.length, 0));
  let pos = 0;
  for (const parte of partes) {
    salida.set(parte, pos);
    pos += parte.length;
  }
  return ok(salida);
}
