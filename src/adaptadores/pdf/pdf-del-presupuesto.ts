import PDFDocument, { type ImagenDelPdf } from "pdfkit";
import { exigirTextoSoportado } from "./caracteres-del-pdf";
import { escribirImagen } from "./imagenes-del-pdf";
import { crearPincel, GROSOR, mm, type Pincel } from "./pincel-del-pdf";

/**
 * El PDF A4 de un presupuesto. Recibe la hoja con los textos, importes y fechas YA formateados (los arma la composición) y solo la reparte en páginas y la dibuja. El pie va en todas las páginas;
 * un bloque (un renglón, el total, los datos bancarios, la firma) nunca se parte, y si no entra en una página vacía se corta la generación (falla cerrado). El encabezado de columnas se repite
 * en la página nueva. Sin hora del reloj adentro: los mismos datos dan los mismos bytes.
 * Chequeo: `pdf-del-presupuesto.test.ts`.
 */
export type ParDelPdf = Readonly<{ rotulo: string; valor: string }>;

export type SeccionDeLaHoja = Readonly<{
  titulo: string;
  descripcion: string | null;
  /** Una celda por columna. */
  renglones: readonly (readonly string[])[];
  subtotal: ParDelPdf;
}>;

export type HojaDePresupuesto = Readonly<{
  /** El título del documento y el de los metadatos. */
  titulo: string;
  /** Sobre el título; `null` en el firmado. */
  marca: string | null;
  /** PNG o JPG; `null` sin logo. */
  logo: Uint8Array | null;
  /** Quién emite (razón social y CUIT): va debajo del logo, antes del título. */
  emisor: readonly ParDelPdf[];
  datos: readonly ParDelPdf[];
  columnas: readonly string[];
  secciones: readonly SeccionDeLaHoja[];
  total: ParDelPdf;
  bancarios: Readonly<{ titulo: string; filas: readonly ParDelPdf[] }> | null;
  firma: Readonly<{
    imagen: Uint8Array;
    nombre: string;
    cargo: string;
    emitido: string;
  }> | null;
  pie: readonly string[];
  creadoEn: Date;
}>;

const ANCHO = mm(210);
const ALTO = mm(297);
const MARGEN = mm(15);
const UTIL = ANCHO - 2 * MARGEN;
const ANCHO_DEL_LOGO = mm(60);
const ALTO_DEL_LOGO = mm(22);
const ALTO_DE_LA_FIRMA = mm(22);
const ANCHO_DE_LA_FIRMA = mm(60);
const AIRE = mm(3);
/** Partes del ancho útil: fecha, descripción, cantidad, precio, descuento, IVA e importe. */
const PARTES = [11, 28, 11, 14, 13, 10, 13] as const;
const TEXTO = { tam: 9 } as const;
const NEGRITA = { tam: 9, negrita: true } as const;
const TITULO = { tam: 14, negrita: true } as const;

/** Un bloque: su alto, y cómo se dibuja en esa posición. */
type Bloque = Readonly<{ alto: number; dibujar: (y: number) => void }>;

const bloqueDeTexto = (p: Pincel, texto: string, estilo: typeof TEXTO | typeof TITULO): Bloque => ({
  alto: p.alto(texto, UTIL, estilo),
  dibujar: (y) => {
    p.texto(texto, MARGEN, y, UTIL, estilo);
  },
});

const par = (p: Pincel, { rotulo, valor }: ParDelPdf, negrita = false): Bloque => {
  const texto = `${rotulo}: ${valor}`;
  return bloqueDeTexto(p, texto, negrita ? NEGRITA : TEXTO);
};

function filaDeLaTabla(p: Pincel, celdas: readonly string[], estilo: typeof TEXTO): Bloque {
  const total = PARTES.reduce((s, n) => s + n, 0);
  const anchos = PARTES.map((n) => (UTIL * n) / total);
  const alto = Math.max(...celdas.map((c, i) => p.alto(c, (anchos[i] ?? 0) - AIRE, estilo)));
  return {
    alto: alto + AIRE / 2,
    dibujar: (y) => {
      let x = MARGEN;
      celdas.forEach((c, i) => {
        const ancho = anchos[i] ?? 0;
        p.texto(c, x, y, ancho - AIRE, estilo, i > 1 ? "right" : "left");
        x += ancho;
      });
    },
  };
}

function bloquesDeLaFirma(
  doc: PDFDocument,
  p: Pincel,
  firma: NonNullable<HojaDePresupuesto["firma"]>,
  imagen: ImagenDelPdf,
): Bloque {
  const lineas = [firma.nombre, firma.cargo, firma.emitido];
  const x = ANCHO - MARGEN - ANCHO_DE_LA_FIRMA;
  const altos = lineas.map((l) => p.alto(l, ANCHO_DE_LA_FIRMA, TEXTO));
  return {
    alto: ALTO_DE_LA_FIRMA + altos.reduce((s, a) => s + a, AIRE),
    dibujar: (y) => {
      doc.image(imagen, x, y, {
        fit: [ANCHO_DE_LA_FIRMA, ALTO_DE_LA_FIRMA],
        align: "center",
      });
      let yTexto = y + ALTO_DE_LA_FIRMA;
      p.linea(x, yTexto, ANCHO - MARGEN, yTexto, GROSOR);
      yTexto += AIRE;
      lineas.forEach((l) => {
        yTexto += p.texto(l, x, yTexto, ANCHO_DE_LA_FIRMA, TEXTO, "center");
      });
    },
  };
}

export async function generarPdfDelPresupuesto(
  hoja: HojaDePresupuesto,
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
  const altoDelPie = hoja.pie.reduce((s, l) => s + p.alto(l, UTIL, TEXTO), AIRE);
  const fondo = ALTO - MARGEN - altoDelPie;
  let y = MARGEN;
  const paginaNueva = (): void => {
    doc.addPage();
    let yPie = fondo + AIRE;
    for (const linea of hoja.pie) yPie += p.texto(linea, MARGEN, yPie, UTIL, TEXTO, "center");
    y = MARGEN;
  };
  const poner = (bloque: Bloque, alCambiarDePagina?: Bloque): void => {
    if (y + bloque.alto > fondo) {
      paginaNueva();
      if (alCambiarDePagina !== undefined) {
        alCambiarDePagina.dibujar(y);
        y += alCambiarDePagina.alto;
      }
      if (y + bloque.alto > fondo) throw new RangeError("un bloque no entra en una hoja del PDF");
    }
    bloque.dibujar(y);
    y += bloque.alto;
  };
  const espacio = (): void => {
    y += AIRE;
  };

  // Antes de dibujar, y de a una: ver `imagenes-del-pdf.ts`.
  const logo = hoja.logo === null ? null : await escribirImagen(doc, hoja.logo);
  const firma =
    hoja.firma === null
      ? null
      : { ...hoja.firma, abierta: await escribirImagen(doc, hoja.firma.imagen) };

  paginaNueva();
  // El logo, arriba a la izquierda y encima del nombre de quien emite (dueño, como en la factura).
  if (logo !== null) {
    doc.image(logo, MARGEN, y, { fit: [ANCHO_DEL_LOGO, ALTO_DEL_LOGO] });
    y += ALTO_DEL_LOGO;
    espacio();
  }
  for (const dato of hoja.emisor) poner(par(p, dato));
  espacio();
  if (hoja.marca !== null) poner(bloqueDeTexto(p, hoja.marca, TITULO));
  poner(bloqueDeTexto(p, hoja.titulo, TITULO));
  for (const dato of hoja.datos) poner(par(p, dato));
  const columnas = filaDeLaTabla(p, hoja.columnas, NEGRITA);
  for (const seccion of hoja.secciones) {
    espacio();
    poner(bloqueDeTexto(p, seccion.titulo, NEGRITA));
    if (seccion.descripcion !== null) poner(bloqueDeTexto(p, seccion.descripcion, TEXTO));
    poner(columnas);
    for (const renglon of seccion.renglones) poner(filaDeLaTabla(p, renglon, TEXTO), columnas);
    poner(par(p, seccion.subtotal));
  }
  espacio();
  poner(par(p, hoja.total, true));
  if (hoja.bancarios !== null) {
    espacio();
    const { titulo, filas } = hoja.bancarios;
    // El bloque bancario no se parte: se mide entero antes de ponerlo.
    const partes = [bloqueDeTexto(p, titulo, NEGRITA), ...filas.map((f) => par(p, f))];
    poner({
      alto: partes.reduce((s, b) => s + b.alto, 0),
      dibujar: (desde) => {
        partes.reduce((yParte, b) => {
          b.dibujar(yParte);
          return yParte + b.alto;
        }, desde);
      },
    });
  }
  if (firma !== null) {
    espacio();
    poner(bloquesDeLaFirma(doc, p, firma, firma.abierta));
  }
  doc.end();
  await terminado;
  const bytes = new Uint8Array(trozos.reduce((suma, t) => suma + t.length, 0));
  let desde = 0;
  for (const trozo of trozos) {
    bytes.set(trozo, desde);
    desde += trozo.length;
  }
  return bytes;
}
