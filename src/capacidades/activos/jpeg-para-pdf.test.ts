import { describe, expect, it } from "vitest";
import {
  bytesDe,
  construirJpeg,
  EOI,
  escaneo,
  segmentoJpeg,
  SOI,
  sof,
} from "../../../test/utilidades/imagenes";
import { analizarJpeg } from "./cabeceras-jpeg";
import { jpegParaPdf } from "./jpeg-para-pdf";

/** El logo JPEG del PDF (DEC-FIS-053): lista de permitidos de segmentos, y todo lo demás fuera o rechazado. */
const LADO = 240;
const DQT = segmentoJpeg(0xdb, [0, ...Array.from({ length: 64 }, () => 16)]);
const DHT = segmentoJpeg(0xc4, [0x00, ...Array.from({ length: 16 }, () => 0), 0]);
const DRI = segmentoJpeg(0xdd, [0, 4]);
const textoEn = (texto: string): number[] => [...texto].map((c) => c.charCodeAt(0));

function jpegCon(antes: readonly number[] = [], medidas = { ancho: 120, alto: 80 }): Uint8Array {
  return construirJpeg({ ...medidas, antes: [...DQT, ...antes, ...DHT] });
}
const marcadoresDe = (bytes: Uint8Array): number[] => {
  const analisis = analizarJpeg(bytes);
  if (!analisis.ok) throw new Error(analisis.error);
  return analisis.valor.segmentos.map((s) => s.marcador);
};

describe("jpegParaPdf: lo que se copia", () => {
  it("un JPEG base con sus tablas pasa entero y conserva sus medidas", () => {
    const entrada = jpegCon([...DRI]);
    const r = jpegParaPdf(entrada, LADO);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor).toEqual(entrada);
    expect(marcadoresDe(r.valor)).toEqual([0xdb, 0xdd, 0xc4, 0xc0, 0xda, 0xd9]);
  });

  it("devuelve un arreglo nuevo y volver a limpiarlo da lo mismo", () => {
    const entrada = jpegCon();
    const r = jpegParaPdf(entrada, LADO);
    if (!r.ok) throw new Error(r.error);
    expect(r.valor).not.toBe(entrada);
    const otra = jpegParaPdf(r.valor, LADO);
    expect(otra.ok && otra.valor).toEqual(r.valor);
  });

  it("un JPEG de un solo componente (gris) pasa", () => {
    const entrada = bytesDe(SOI, DQT, sof(100, 100, { componentes: 1 }), escaneo(), EOI);
    expect(jpegParaPdf(entrada, LADO).ok).toBe(true);
  });
});

describe("jpegParaPdf: lo que se descarta (una violación por cada segmento)", () => {
  it.each([
    ["APP0 JFIF con miniatura", 0xe0, [...textoEn("JFXX"), 0, 0x10, 1, 2, 3]],
    ["APP1 EXIF con ubicación", 0xe1, [...textoEn("Exif"), 0, 0, 0x47, 0x50, 0x53]],
    ["APP1 XMP", 0xe1, [...textoEn("http://ns.adobe.com/xap/1.0/"), 0, 1, 2]],
    ["APP2 perfil ICC", 0xe2, [...textoEn("ICC_PROFILE"), 0, 1, 1, 9, 9, 9]],
    ["APP13 Photoshop/IPTC", 0xed, [...textoEn("Photoshop 3.0"), 0, 8, 4]],
    ["APP14 Adobe", 0xee, [...textoEn("Adobe"), 0, 100, 0, 0, 0, 0, 1]],
    ["APP15", 0xef, [1, 2, 3]],
    ["comentario", 0xfe, textoEn("hecho por Alguien en su casa")],
  ] as const)("%s no llega al PDF", (_nombre, marcador, datos) => {
    const sucio = jpegCon(segmentoJpeg(marcador, datos));
    const r = jpegParaPdf(sucio, LADO);
    if (!r.ok) throw new Error(r.error);
    expect(r.valor.length).toBeLessThan(sucio.length);
    expect(r.valor).toEqual(jpegCon());
    expect(marcadoresDe(r.valor)).not.toContain(marcador);
  });

  it("los bytes después del EOI y el relleno entre segmentos no pasan", () => {
    const entrada = construirJpeg({
      ancho: 90,
      alto: 60,
      antes: [...DQT, 0xff, 0xff],
      cola: [1, 2, 3, 4],
    });
    const r = jpegParaPdf(entrada, LADO);
    if (!r.ok) throw new Error(r.error);
    expect(r.valor.slice(-2)).toEqual(Uint8Array.from(EOI));
    expect(r.valor.length).toBeLessThan(entrada.length);
  });
});

describe("jpegParaPdf: lo que se rechaza (el PDF sale sin logo)", () => {
  it("un progresivo (SOF2)", () => {
    const entrada = bytesDe(SOI, DQT, sof(100, 100, { marcador: 0xc2 }), escaneo(), EOI);
    expect(jpegParaPdf(entrada, LADO)).toEqual({ ok: false, error: "JPEG_NO_PERMITIDO" });
  });

  it("cualquier otro SOF (secuencial extendido, sin pérdida) y los de 12 bits", () => {
    for (const marcador of [0xc1, 0xc3, 0xc9]) {
      const entrada = bytesDe(SOI, DQT, sof(100, 100, { marcador }), escaneo(), EOI);
      expect(jpegParaPdf(entrada, LADO).ok).toBe(false);
    }
    const de12 = bytesDe(SOI, DQT, sof(100, 100, { precision: 12 }), escaneo(), EOI);
    expect(jpegParaPdf(de12, LADO).ok).toBe(false);
  });

  it("CMYK/YCCK (cuatro componentes) y cero componentes", () => {
    const cmyk = bytesDe(SOI, DQT, sof(100, 100, { componentes: 4 }), escaneo(), EOI);
    expect(jpegParaPdf(cmyk, LADO)).toEqual({ ok: false, error: "JPEG_NO_PERMITIDO" });
    const dos = bytesDe(SOI, DQT, sof(100, 100, { componentes: 2 }), escaneo(), EOI);
    expect(jpegParaPdf(dos, LADO).ok).toBe(false);
  });

  it("un marcador que no está en la lista (DNL, DHP, EXP, JPG0, TEM)", () => {
    for (const marcador of [0xdc, 0xde, 0xdf, 0xf0]) {
      const entrada = jpegCon(segmentoJpeg(marcador, [0, 1, 2, 3]));
      expect(jpegParaPdf(entrada, LADO)).toEqual({ ok: false, error: "JPEG_NO_PERMITIDO" });
    }
  });

  it("un lado fuera de 1 a 240", () => {
    expect(jpegParaPdf(jpegCon([], { ancho: 241, alto: 10 }), LADO).ok).toBe(false);
    expect(jpegParaPdf(jpegCon([], { ancho: 10, alto: 241 }), LADO).ok).toBe(false);
    expect(jpegParaPdf(jpegCon([], { ancho: 240, alto: 240 }), LADO).ok).toBe(true);
    expect(jpegParaPdf(jpegCon([], { ancho: 0, alto: 10 }), LADO).ok).toBe(false);
  });

  it("lo que no es un JPEG legible (vacío, otro formato, truncado, sin escaneo)", () => {
    expect(jpegParaPdf(new Uint8Array(0), LADO).ok).toBe(false);
    expect(jpegParaPdf(bytesDe([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0]), LADO).ok).toBe(false);
    const entero = jpegCon();
    expect(jpegParaPdf(entero.subarray(0, entero.length - 10), LADO).ok).toBe(false);
    expect(jpegParaPdf(bytesDe(SOI, DQT, sof(10, 10), EOI), LADO).ok).toBe(false);
  });
});
