import PDFDocument from "pdfkit";
import { exigirTextoSoportado } from "./caracteres-del-pdf";
import { crearPincel, mm } from "./pincel-del-pdf";

/** El PDF A4 de un pedido de pago que se manda por fuera del sistema (DEC-COM-276): el mismo texto que habría llevado el correo, repartido en hojas. Los textos, importes y fechas llegan ya formateados. */
const ANCHO = mm(210);
const ALTO = mm(297);
const MARGEN = mm(15);
const UTIL = ANCHO - 2 * MARGEN;
const TEXTO = { tam: 11 } as const;

export async function generarPdfDelPedido(
  hoja: Readonly<{ titulo: string; texto: string; creadoEn: Date }>,
): Promise<Uint8Array<ArrayBuffer>> {
  exigirTextoSoportado(hoja.titulo);
  const doc = new PDFDocument({
    size: [ANCHO, ALTO],
    margin: 0,
    autoFirstPage: false,
    info: { Title: hoja.titulo, CreationDate: hoja.creadoEn, ModDate: hoja.creadoEn },
  });
  const trozos: Uint8Array[] = [];
  doc.on("data", (trozo) => trozos.push(trozo));
  const terminado = new Promise<void>((resolver, rechazar) => {
    doc.on("end", resolver);
    doc.on("error", rechazar);
  });
  const p = crearPincel(doc, true);
  let y = MARGEN;
  doc.addPage();
  for (const linea of hoja.texto.split("\n")) {
    // Un renglón vacío ocupa lo mismo que uno de texto.
    const alto = p.alto(linea === "" ? " " : linea, UTIL, TEXTO);
    if (y + alto > ALTO - MARGEN) {
      doc.addPage();
      y = MARGEN;
    }
    if (linea !== "") p.texto(linea, MARGEN, y, UTIL, TEXTO);
    y += alto;
  }
  doc.end();
  await terminado;
  return new Uint8Array(Buffer.concat(trozos));
}
