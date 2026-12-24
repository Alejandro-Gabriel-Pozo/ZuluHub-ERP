/**
 * Los tipos de `pdfkit` 0.20.2 que usa el adaptador de PDF, y nada más. El paquete no trae tipos propios y `@types/pdfkit` no es una
 * dependencia aprobada: se declara acá lo que se usa (y se prueba con el PDF real), así que usar algo que no está declarado no compila.
 * Previene: `any` implícito en el único lugar que toca la librería. Chequeo: `pdf-de-la-factura.test.ts` corre estas llamadas de verdad.
 */
declare module "pdfkit" {
  interface OpcionesDeTexto {
    width?: number;
    align?: "left" | "center" | "right";
    continued?: boolean;
    lineGap?: number;
    lineBreak?: boolean;
  }

  /** Lo de `image()` de pdfkit 0.20.2 que se usa: el logo entra entero y centrado en un cuadrado (`fit`, `align` y `valign` son del propio pdfkit). */
  interface OpcionesDeImagen {
    fit?: readonly [number, number];
    align?: "center";
    valign?: "center";
  }

  interface OpcionesDelDocumento {
    size?: readonly [number, number];
    margin?: number;
    autoFirstPage?: boolean;
    compress?: boolean;
    info?: Readonly<{ Title?: string; CreationDate?: Date; ModDate?: Date }>;
  }

  /** Una imagen ya abierta. `image` es el lector de PNG (un JPG no lo tiene). Internos de la versión fijada: los usa `imagenes-del-pdf.ts`. */
  export interface ImagenDelPdf {
    readonly width: number;
    readonly height: number;
    readonly image?: {
      readonly imgData: Uint8Array;
      decodePixels(alTerminar: (pixeles: Uint8Array) => void): void;
    };
    embed(documento: PDFDocument): void;
  }

  export default class PDFDocument {
    constructor(opciones?: OpcionesDelDocumento);
    on(evento: "data", escuchar: (trozo: Uint8Array) => void): this;
    on(evento: "end", escuchar: () => void): this;
    on(evento: "error", escuchar: (error: Error) => void): this;
    addPage(opciones?: Readonly<{ size?: readonly [number, number]; margin?: number }>): this;
    font(nombre: string): this;
    fontSize(tamano: number): this;
    fillColor(color: string): this;
    strokeColor(color: string): this;
    lineWidth(grosor: number): this;
    text(texto: string, x: number, y: number, opciones?: OpcionesDeTexto): this;
    text(texto: string, opciones?: OpcionesDeTexto): this;
    heightOfString(texto: string, opciones?: OpcionesDeTexto): number;
    widthOfString(texto: string, opciones?: OpcionesDeTexto): number;
    currentLineHeight(conInterlineado?: boolean): number;
    image(imagen: Buffer, x: number, y: number, opciones?: OpcionesDeImagen): this;
    rect(x: number, y: number, ancho: number, alto: number): this;
    /** PNG o JPG; `fit` la achica sin deformar dentro de ese rectángulo. */
    openImage(bytes: Uint8Array): ImagenDelPdf;
    image(
      imagen: ImagenDelPdf,
      x: number,
      y: number,
      opciones: Readonly<{ fit: readonly [number, number]; align?: "center" | "right" }>,
    ): this;
    moveTo(x: number, y: number): this;
    lineTo(x: number, y: number): this;
    fill(color?: string): this;
    stroke(color?: string): this;
    end(): void;
  }
}
