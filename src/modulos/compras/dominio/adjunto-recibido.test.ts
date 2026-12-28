import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { TIPO_DE_CONTENIDO_DOCX } from "../../../puertos/almacen-de-archivos";
import {
  claveDelAdjuntoRecibido,
  MAXIMO_DE_ADJUNTOS_POR_CORREO,
  nombreDelAdjuntoRecibido,
  tipoDelContenido,
} from "./adjunto-recibido";

/** Un ZIP mínimo (local + índice + fin), con cada entrada guardada o desinflada. El CRC va en cero: no se lee. */
function zip(entradas: Readonly<Record<string, string>>, desinflar = true): Uint8Array {
  const locales: Buffer[] = [];
  const indice: Buffer[] = [];
  let en = 0;
  for (const [nombre, texto] of Object.entries(entradas)) {
    const datos = desinflar ? deflateRawSync(Buffer.from(texto)) : Buffer.from(texto);
    const n = Buffer.from(nombre);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(desinflar ? 8 : 0, 8);
    local.writeUInt32LE(datos.length, 18);
    local.writeUInt16LE(n.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(desinflar ? 8 : 0, 10);
    central.writeUInt32LE(datos.length, 20);
    central.writeUInt16LE(n.length, 28);
    central.writeUInt32LE(en, 42);
    locales.push(local, n, datos);
    indice.push(central, n);
    en += local.length + n.length + datos.length;
  }
  const cola = Buffer.concat(indice);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(Object.keys(entradas).length, 10);
  fin.writeUInt32LE(cola.length, 12);
  fin.writeUInt32LE(en, 16);
  return new Uint8Array(Buffer.concat([...locales, cola, fin]));
}

const TIPOS = '<Types><Override ContentType="application/vnd.ms-word.main+xml"/></Types>';
const WORD = { "[Content_Types].xml": TIPOS, "word/document.xml": "<document/>" };
const texto = (t: string) => new TextEncoder().encode(t);
const motivo = (bytes: Uint8Array) => {
  const r = tipoDelContenido(bytes);
  return r.ok ? r.valor : r.error;
};

describe("qué es un adjunto recibido: lo dice el contenido", () => {
  it("PDF, JPG y PNG por sus primeros bytes", () => {
    expect(motivo(texto("%PDF-1.7 ..."))).toBe("application/pdf");
    expect(motivo(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(motivo(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
      "image/png",
    );
  });

  it("un Word sin macros se acepta, comprimido o no", () => {
    expect(motivo(zip(WORD))).toBe(TIPO_DE_CONTENIDO_DOCX);
    expect(motivo(zip(WORD, false))).toBe(TIPO_DE_CONTENIDO_DOCX);
  });

  it("con proyecto de macros, o declarado como habilitado para macros, es MACROS aunque se llame .docx", () => {
    expect(motivo(zip({ ...WORD, "word/vbaProject.bin": "x" }))).toBe("MACROS");
    expect(motivo(zip({ ...WORD, "word/VBAPROJECT.BIN": "x" }))).toBe("MACROS");
    expect(
      motivo(
        zip({
          ...WORD,
          "[Content_Types].xml":
            '<Override ContentType="application/vnd.ms-word.document.macroEnabled.main+xml"/>',
        }),
      ),
    ).toBe("MACROS");
  });

  it("otro paquete, otro formato, vacío, roto o demasiado grande no entran", () => {
    expect(motivo(zip({ "xl/workbook.xml": "<x/>", "[Content_Types].xml": TIPOS }))).toBe(
      "FORMATO",
    );
    expect(motivo(texto("<html></html>"))).toBe("FORMATO");
    expect(motivo(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).toBe("FORMATO");
    expect(motivo(new Uint8Array())).toBe("DANADO");
    expect(motivo(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]))).toBe("DANADO");
    expect(motivo(zip(WORD).slice(0, 60))).toBe("DANADO");
    const enorme = new Uint8Array(10 * 1024 * 1024 + 1);
    enorme.set(texto("%PDF-"));
    expect(motivo(enorme)).toBe("TAMANO");
  });

  it("el nombre se limpia y, si no queda nada, es neutro", () => {
    expect(nombreDelAdjuntoRecibido("retención de julio.docx", TIPO_DE_CONTENIDO_DOCX)).toBe(
      "retención de julio.docx",
    );
    expect(nombreDelAdjuntoRecibido(null, TIPO_DE_CONTENIDO_DOCX)).toBe("Archivo.docx");
    expect(nombreDelAdjuntoRecibido("___", null)).toBe("Archivo");
  });
});

/** Un paquete válido al que se le puede tocar cualquier byte. */
const conCambio = (cambiar: (b: Buffer) => void, desinflar = true) => {
  const b = Buffer.from(zip(WORD, desinflar));
  cambiar(b);
  return motivo(new Uint8Array(b));
};
const indiceDe = (b: Buffer) => b.readUInt32LE(b.length - 22 + 16);

describe("un paquete ZIP torcido no se acepta por las dudas", () => {
  it("el fin del índice se encuentra aunque después venga un comentario", () => {
    const con = Buffer.concat([Buffer.from(zip(WORD)), Buffer.alloc(200, 0x20)]);
    expect(motivo(new Uint8Array(con))).toBe(TIPO_DE_CONTENIDO_DOCX);
  });

  it("índice mal ubicado, entrada sin firma, o más entradas de las que se leen", () => {
    expect(conCambio((b) => b.writeUInt32LE(b.length, b.length - 6))).toBe("DANADO");
    expect(conCambio((b) => b.writeUInt32LE(0, indiceDe(b)))).toBe("DANADO");
    expect(conCambio((b) => b.writeUInt16LE(2001, b.length - 12))).toBe("DANADO");
    expect(conCambio((b) => b.writeUInt16LE(3, b.length - 12))).toBe("DANADO");
  });

  it("los campos extra y de comentario de cada entrada se saltean", () => {
    const con = (extra: number, comentario: number) => {
      const b = Buffer.from(zip(WORD));
      const en = indiceDe(b);
      const largo = 46 + b.readUInt16LE(en + 28);
      const primera = Buffer.from(b.subarray(en, en + largo));
      primera.writeUInt16LE(extra, 30);
      primera.writeUInt16LE(comentario, 32);
      const fin = Buffer.from(b.subarray(b.length - 22));
      fin.writeUInt32LE(b.readUInt32LE(b.length - 10) + extra + comentario, 12);
      return motivo(
        new Uint8Array(
          Buffer.concat([
            b.subarray(0, en),
            primera,
            Buffer.alloc(extra + comentario),
            b.subarray(en + largo, b.length - 22),
            fin,
          ]),
        ),
      );
    };
    expect(con(4, 0)).toBe(TIPO_DE_CONTENIDO_DOCX);
    expect(con(0, 6)).toBe(TIPO_DE_CONTENIDO_DOCX);
  });

  it("la tabla de tipos ilegible es DANADO: sin encabezado, fuera del archivo, método desconocido o datos rotos", () => {
    // La primera entrada local (en 0) es la tabla de tipos.
    expect([
      conCambio((b) => b.writeUInt32LE(4, indiceDe(b) + 42)),
      conCambio((b) => b.writeUInt32LE(b.length, indiceDe(b) + 42)),
      conCambio((b) => b.writeUInt32LE(b.length, indiceDe(b) + 20)),
      conCambio((b) => b.writeUInt16LE(99, indiceDe(b) + 10)),
      conCambio((b) => b.writeUInt16LE(8, indiceDe(b) + 10), false),
      conCambio((b) => b.writeUInt16LE(1, 26)),
    ]).toEqual(Array(6).fill("DANADO"));
    expect(conCambio((b) => b.writeUInt32LE(b.length, indiceDe(b) + 42))).toBe("DANADO");
    expect(conCambio((b) => b.writeUInt32LE(b.length, indiceDe(b) + 20))).toBe("DANADO");
    expect(conCambio((b) => b.writeUInt16LE(99, indiceDe(b) + 10))).toBe("DANADO");
    expect(conCambio((b) => b.writeUInt16LE(8, indiceDe(b) + 10), false)).toBe("DANADO");
    expect(conCambio((b) => b.writeUInt16LE(1, 26))).toBe("DANADO");
  });

  it("sin el documento de Word o sin la tabla de tipos es FORMATO; vbaData es MACROS; una tabla enorme no se infla", () => {
    expect(motivo(zip({ "[Content_Types].xml": TIPOS }))).toBe("FORMATO");
    expect(motivo(zip({ "word/document.xml": "<d/>" }))).toBe("FORMATO");
    expect(motivo(zip({ ...WORD, "word/vbaData.xml": "x" }))).toBe("MACROS");
    expect(motivo(zip({ ...WORD, "[Content_Types].xml": "<x>vbaProject</x>" }))).toBe("MACROS");
    expect(motivo(zip({ ...WORD, "[Content_Types].xml": " ".repeat(1_048_577) }))).toBe("DANADO");
    expect(motivo(zip({ ...WORD, "[Content_Types].xml": " ".repeat(1_048_576) }))).toBe(
      TIPO_DE_CONTENIDO_DOCX,
    );
  });

  it("10 MB justos todavía entran; una firma a medias no es ese formato", () => {
    const justo = new Uint8Array(10 * 1024 * 1024);
    justo.set(texto("%PDF-"));
    expect(motivo(justo)).toBe("application/pdf");
    expect(motivo(texto("%PDF"))).toBe("FORMATO");
    expect(motivo(new Uint8Array([0xff, 0xd8, 0x00]))).toBe("FORMATO");
    expect(motivo(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x00]))).toBe(
      "FORMATO",
    );
    expect(motivo(new Uint8Array([0x50, 0x4b, 0x05, 0x06]))).toBe("FORMATO");
  });
});

describe("nombre, cupo y clave", () => {
  it("la extensión del nombre neutro sale del tipo", () => {
    expect(nombreDelAdjuntoRecibido(null, "application/pdf")).toBe("Archivo.pdf");
    expect(nombreDelAdjuntoRecibido("", "image/jpeg")).toBe("Archivo.jpg");
    expect(nombreDelAdjuntoRecibido(null, null)).toBe("Archivo");
  });

  it("la clave del objeto lleva empresa, respuesta y huella; el cupo es de 20", () => {
    expect(claveDelAdjuntoRecibido("e", "r", "h")).toBe("recibidos/e/r/h");
    expect(MAXIMO_DE_ADJUNTOS_POR_CORREO).toBe(20);
  });
});
