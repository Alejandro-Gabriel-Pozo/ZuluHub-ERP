import { inflateSync } from "node:zlib";
import type PDFDocument from "pdfkit";
import type { ImagenDelPdf } from "pdfkit";

/**
 * Las imágenes de un PDF, escritas en el documento de a una y en el orden en que se piden. `pdfkit` descomprime en segundo plano los PNG con
 * transparencia y escribe cada uno cuando termina: con dos (logo y firma) el orden de los objetos dependía de cuál terminara primero, y los
 * mismos datos daban bytes distintos. Además un PNG con los datos rotos cortaba el PROCESO entero (el error salía de una función de aviso, sin
 * nadie que lo atrape): acá se descomprime antes, y la generación se rechaza.
 * Parchea un interno de `pdfkit` (`image.decodePixels`): al actualizar `pdfkit` o `png-js`, correr entero `adaptadores/pdf`.
 * Chequeo: `imagenes-del-pdf.test.ts`.
 */
export async function escribirImagen(doc: PDFDocument, bytes: Uint8Array): Promise<ImagenDelPdf> {
  const imagen = doc.openImage(bytes);
  const png = imagen.image;
  if (png !== undefined) inflateSync(png.imgData);
  let escrita = Promise.resolve();
  if (png !== undefined) {
    const descomprimir = png.decodePixels.bind(png);
    png.decodePixels = (alTerminar) => {
      escrita = new Promise((resolver, rechazar) => {
        descomprimir((pixeles) => {
          try {
            alTerminar(pixeles);
            resolver();
          } catch (error) {
            rechazar(error instanceof Error ? error : new Error(String(error)));
          }
        });
      });
    };
  }
  imagen.embed(doc);
  await escrita;
  return imagen;
}
