import PDFDocument from "pdfkit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { entradaDelPdf } from "../../apps/web/pantallas/pdf-de-la-factura";
import {
  generarPdfDeLaFactura,
  type MotivoDeFallaDelLogo,
} from "../../src/adaptadores/pdf/pdf-de-la-factura";
import { modeloDeImpresion } from "../../src/modulos/fiscal/dominio/modelo-de-impresion";
import {
  bytesDe,
  construirJpeg,
  EOI,
  escaneo,
  segmentoJpeg,
  SOI,
  sof,
} from "../utilidades/imagenes";
import {
  consumidorFinal,
  facturaArmada,
  imprimibleDe,
  receptorInscripto,
  renglon,
} from "../utilidades/facturacion";
import { imagenesDelPdf, leerElPdf } from "../utilidades/pdf";

/**
 * El logo en el PDF de la factura (DEC-FIS-054), con el generador REAL y el modelo REAL. Lo que se comprueba: con logo el PDF lo lleva en cada hoja y NO pierde ni mueve ningún texto del comprobante;
 * sin logo, o con un logo que no sirve, o si pdfkit falla al embeberlo (también a mitad del documento), el PDF sale COMPLETO y sin logo, byte por byte igual al de siempre, y la falla se avisa con su motivo.
 * El logo es sintético (bytes mínimos de un JPEG): ningún logo ni dato de un cliente real.
 */
const MARCA = { nombreDeFantasia: "Panadería de prueba", logoUrl: null, colorPrincipal: null };
type Modelo = Parameters<typeof entradaDelPdf>[0];

function modeloDe(renglones = 1, receptor = consumidorFinal): Modelo {
  const c = facturaArmada(
    receptor,
    Array.from({ length: renglones }, (_, i) => renglon("1000.00", "1", "21", null, `Pan ${i}`)),
  );
  const r = modeloDeImpresion(imprimibleDe(c, { sucursalNombre: "Sucursal Centro" }), MARCA);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
}

const DQT = segmentoJpeg(0xdb, [0, ...Array.from({ length: 64 }, () => 16)]);
const DHT = segmentoJpeg(0xc4, [0x00, ...Array.from({ length: 16 }, () => 0), 0]);
const aDataUri = (bytes: Uint8Array, tipo = "image/jpeg"): string =>
  `data:${tipo};base64,${Buffer.from(bytes).toString("base64")}`;
const JPEG = construirJpeg({ ancho: 120, alto: 80, antes: [...DQT, ...DHT] });
const LOGO = aDataUri(JPEG);

const cuenta = (pdf: Uint8Array, aguja: string): number =>
  Buffer.from(pdf).toString("latin1").split(aguja).length - 1;
const generar = (m: Modelo, logo: string | null | undefined, falla?: (m: string) => void) => {
  const entrada = entradaDelPdf(m, logo);
  return generarPdfDeLaFactura(
    falla === undefined ? entrada : { ...entrada, alFallarElLogo: falla },
  );
};

afterEach(() => vi.restoreAllMocks());

describe("el PDF con logo", () => {
  it("se escribe una sola vez en el archivo y se dibuja en cada hoja, también con varias", async () => {
    const m = modeloDe(70);
    const sin = await generar(m, undefined);
    const con = await generar(m, LOGO);
    const hojas = await imagenesDelPdf(con);
    expect(hojas.length).toBeGreaterThan(1);
    expect(hojas.map((imagenes) => imagenes.length)).toEqual(hojas.map(() => 1));
    expect(cuenta(sin, "/DCTDecode")).toBe(0);
    expect(cuenta(con, "/DCTDecode")).toBe(1);
  });

  it("no pierde ni agrega ningún texto del comprobante: los mismos trozos que sin logo", async () => {
    const m = modeloDe();
    const trozos = async (logo: string | undefined): Promise<string[]> =>
      (await leerElPdf(await generar(m, logo))).flatMap((p) => p.trozos.map((t) => t.texto)).sort();
    expect(await trozos(LOGO)).toEqual(await trozos(undefined));
  });

  it("el logo se dibuja de 16 mm como máximo, arriba a la izquierda y dentro de la celda del emisor, y no pisa el nombre ni la letra", async () => {
    const m = modeloDe();
    const pdf = await generar(m, LOGO);
    const [pagina] = await leerElPdf(pdf);
    const [[logo, ...otras] = []] = await imagenesDelPdf(pdf);
    expect(otras).toEqual([]);
    expect(logo).toBeDefined();
    if (logo === undefined || pagina === undefined) return;
    const MM = 72 / 25.4;
    // El logo es de 120 por 80: entra entero en el cuadrado de 16 mm (el lado mayor, a 16 mm) sin deformarse.
    expect(logo.ancho).toBeCloseTo(16 * MM, 0);
    expect(logo.alto).toBeCloseTo((16 * MM * 80) / 120, 0);
    const letra = pagina.trozos.find((t) => t.texto === "B");
    const nombre = pagina.trozos.find((t) => t.texto.includes("Sucursal Centro"));
    expect(letra).toBeDefined();
    expect(nombre).toBeDefined();
    // A la izquierda de la letra, y el nombre empieza a la derecha del logo en la misma franja.
    expect(logo.x + logo.ancho).toBeLessThan(letra?.x ?? 0);
    expect(nombre?.x ?? 0).toBeGreaterThanOrEqual(logo.x + logo.ancho);
    // Arriba de la hoja: dentro del borde superior del encabezado (los 40 mm de arriba).
    expect(pagina.alto - (logo.y + logo.alto)).toBeLessThan(40 * MM);
  });

  it("un nombre corto queda centrado a la altura del logo, como en la hoja en pantalla", async () => {
    const pdf = await generar(modeloDe(), LOGO);
    const [pagina] = await leerElPdf(pdf);
    const [[logo] = []] = await imagenesDelPdf(pdf);
    const nombre = pagina?.trozos.find((t) => t.texto.includes("Sucursal Centro"));
    expect(nombre).toBeDefined();
    expect(logo).toBeDefined();
    if (nombre === undefined || logo === undefined) return;
    // La imagen apaisada (120 por 80) está centrada en el recuadro: su centro es el del recuadro. El texto se mide desde su línea base.
    const centroDelLogo = logo.y + logo.alto / 2;
    const centroDelNombre = nombre.y + nombre.alto / 3;
    // Sin centrar quedaría a unos 15 puntos; el margen cubre la interlínea.
    expect(Math.abs(centroDelNombre - centroDelLogo)).toBeLessThan(4);
  });

  it("repetir el pedido da el mismo PDF byte a byte", async () => {
    const m = modeloDe(3);
    expect(Buffer.from(await generar(m, LOGO)).equals(Buffer.from(await generar(m, LOGO)))).toBe(
      true,
    );
  });

  it("un logo de un componente (gris) también se embebe", async () => {
    const gris = bytesDe(SOI, DQT, DHT, sof(60, 60, { componentes: 1 }), escaneo(), EOI);
    expect(cuenta(await generar(modeloDe(), aDataUri(gris)), "/DCTDecode")).toBe(1);
  });
});

describe("el PDF sin logo es el de siempre", () => {
  it.each([undefined, null])("con logo %s: sin imagen y sin aviso", async (logo) => {
    const avisos: string[] = [];
    const m = modeloDe(3);
    const pdf = await generar(m, logo, (motivo) => avisos.push(motivo));
    expect(cuenta(pdf, "/DCTDecode")).toBe(0);
    expect(avisos).toEqual([]);
    expect(Buffer.from(pdf).equals(Buffer.from(await generar(m, undefined)))).toBe(true);
  });
});

describe("el logo que no sirve no rompe el PDF: sale completo, sin logo y con el aviso", () => {
  const sinLogo = async (m: Modelo) => Buffer.from(await generar(m, undefined));

  it.each([
    ["un data: de WebP", aDataUri(new Uint8Array([1, 2, 3]), "image/webp")],
    ["un data: de PNG", aDataUri(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), "image/png")],
    ["una URL de afuera", "https://res.cloudinary.com/demo/image/upload/v1/logo.jpg"],
    ["una ruta de archivo", "/etc/passwd"],
    ["un texto cualquiera", "logo"],
    ["base64 con basura", "data:image/jpeg;base64,@@@@"],
    ["bytes que no son un JPEG", aDataUri(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))],
    [
      "un JPEG progresivo",
      aDataUri(bytesDe(SOI, DQT, sof(100, 80, { marcador: 0xc2 }), escaneo(), EOI)),
    ],
    ["un JPEG CMYK", aDataUri(bytesDe(SOI, DQT, sof(100, 80, { componentes: 4 }), escaneo(), EOI))],
    ["un JPEG de 241 de ancho", aDataUri(construirJpeg({ ancho: 241, alto: 10, antes: DQT }))],
    ["un JPEG cortado", aDataUri(JPEG.subarray(0, JPEG.length - 12))],
    ["un texto enorme", `data:image/jpeg;base64,${"A".repeat(200_000)}`],
  ])("%s", async (_nombre, logo) => {
    const avisos: MotivoDeFallaDelLogo[] = [];
    const m = modeloDe(3);
    const pdf = await generar(m, logo, (motivo) => avisos.push(motivo as MotivoDeFallaDelLogo));
    expect(Buffer.from(pdf).equals(await sinLogo(m))).toBe(true);
    expect(avisos).toEqual(["LOGO_INVALIDO"]);
  });

  it("si pdfkit no puede embeberlo en la primera hoja, el PDF sale completo sin logo", async () => {
    vi.spyOn(PDFDocument.prototype, "image").mockImplementation(() => {
      throw new Error("no se puede");
    });
    const avisos: string[] = [];
    const m = modeloDe(3);
    const pdf = await generar(m, LOGO, (motivo) => avisos.push(motivo));
    vi.restoreAllMocks();
    expect(Buffer.from(pdf).equals(await sinLogo(m))).toBe(true);
    expect(avisos).toEqual(["EMBEBIDO"]);
  });

  it("si falla a mitad del documento (la segunda hoja), el PDF sale con TODAS las hojas y ninguna con logo", async () => {
    const m = modeloDe(70);
    type Dibujar = (this: PDFDocument, ...argumentos: unknown[]) => PDFDocument;
    const real = Reflect.get(PDFDocument.prototype, "image") as Dibujar;
    let llamadas = 0;
    vi.spyOn(PDFDocument.prototype, "image").mockImplementation(function (
      this: PDFDocument,
      ...argumentos: unknown[]
    ) {
      llamadas += 1;
      if (llamadas === 2) throw new Error("falla a mitad");
      return real.apply(this, argumentos);
    });
    const avisos: string[] = [];
    const pdf = await generar(m, LOGO, (motivo) => avisos.push(motivo));
    vi.restoreAllMocks();
    expect(llamadas).toBeGreaterThanOrEqual(2);
    expect(cuenta(pdf, "/DCTDecode")).toBe(0);
    expect(avisos).toEqual(["EMBEBIDO"]);
    expect(Buffer.from(pdf).equals(await sinLogo(m))).toBe(true);
    expect((await leerElPdf(pdf)).length).toBeGreaterThan(1);
  });

  it("si pdfkit no puede ni abrirlo, el PDF sale completo sin logo", async () => {
    vi.spyOn(PDFDocument.prototype, "openImage").mockImplementation(() => {
      throw new Error("no se puede abrir");
    });
    const avisos: string[] = [];
    const m = modeloDe(3);
    const pdf = await generar(m, LOGO, (motivo) => avisos.push(motivo));
    vi.restoreAllMocks();
    expect(Buffer.from(pdf).equals(await sinLogo(m))).toBe(true);
    expect(avisos).toEqual(["EMBEBIDO"]);
  });

  it("un aviso que lanza no tapa el PDF", async () => {
    const m = modeloDe();
    const pdf = await generar(m, "logo", () => {
      throw new Error("el registro se cayó");
    });
    expect(Buffer.from(pdf).equals(await sinLogo(m))).toBe(true);
  });

  it("otros errores del PDF (un renglón que no entra) siguen cortando: el logo no los tapa", async () => {
    const m = modeloDe();
    const entrada = entradaDelPdf(m, LOGO);
    await expect(generarPdfDeLaFactura({ ...entrada, importes: [] })).rejects.toThrow(
      /importe por cada renglón/,
    );
  });
});

describe("el logo viene del modelo con un receptor identificado", () => {
  it("una factura A con logo lleva los mismos datos fiscales que sin logo", async () => {
    const m = modeloDe(1, receptorInscripto);
    const con = (await leerElPdf(await generar(m, LOGO))).map((p) => p.texto).join(" ");
    const sin = (await leerElPdf(await generar(m, undefined))).map((p) => p.texto).join(" ");
    expect(con.split(" ").sort()).toEqual(sin.split(" ").sort());
  });
});
