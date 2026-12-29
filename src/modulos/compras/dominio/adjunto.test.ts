import { describe, expect, it } from "vitest";
import { LARGO_MAXIMO_DEL_NOMBRE_DE_ARCHIVO } from "../../../puertos/almacen-de-archivos";
import {
  claveDefinitivaDe,
  clavePendienteDe,
  datosDeLaSubidaDesdeEntrada,
  esTipoDeArchivo,
  nombreDeArchivoParaMostrar,
} from "./adjunto";

const H = "a".repeat(64);

describe("nombre de archivo para mostrar", () => {
  it.each([
    [
      "Captura de pantalla 2026-12-16 a las 10.30.45.png",
      "Captura de pantalla 2026-12-16 a las 10.30.45.png",
    ],
    // El espacio fino que pone macOS antes de «a. m.» (U+202F) y el de no corte pasan a espacio común.
    [
      "Captura de pantalla a las 10.30.45 a. m..png",
      "Captura de pantalla a las 10.30.45 a. m..png",
    ],
    ["Factura_0001-00001234 (1).pdf", "Factura 0001-00001234 (1).pdf"],
    ["IMG_1234.JPG", "IMG 1234.JPG"],
    ["WhatsApp Image 2026-12-16 at 10.31.02.jpeg", "WhatsApp Image 2026-12-16 at 10.31.02.jpeg"],
    ["Recibo año 2026 ñandú.pdf", "Recibo año 2026 ñandú.pdf"],
    ["a b c.pdf", "a b c.pdf"],
  ])("%j → %j", (entrada, salida) => {
    expect(nombreDeArchivoParaMostrar(entrada, "application/pdf")).toBe(salida);
  });

  it("saca lo que la lista no permite (emojis, símbolos, saltos de línea, <, >, =, @) y no deja empezar con + ni -", () => {
    expect(nombreDeArchivoParaMostrar("Factura 😀 <x>=@\n.pdf", "application/pdf")).toBe(
      "Factura x .pdf",
    );
    expect(nombreDeArchivoParaMostrar("--=cmd.pdf", "application/pdf")).toBe("cmd.pdf");
    expect(nombreDeArchivoParaMostrar("+54911.pdf", "application/pdf")).toBe("54911.pdf");
  });

  it("si queda vacío o sin letras, usa un nombre neutro según el tipo", () => {
    expect(nombreDeArchivoParaMostrar("", "application/pdf")).toBe("Archivo.pdf");
    expect(nombreDeArchivoParaMostrar("😀😀", "image/jpeg")).toBe("Archivo.jpg");
    expect(nombreDeArchivoParaMostrar("   ", "image/png")).toBe("Archivo.png");
    expect(nombreDeArchivoParaMostrar("123-456", "application/pdf")).toBe("Archivo.pdf");
  });

  it("recorta al máximo conservando la extensión, contando por caracter y no por byte", () => {
    const largo = `${"ñ".repeat(300)}.pdf`;
    const salida = nombreDeArchivoParaMostrar(largo, "application/pdf");
    expect(Array.from(salida)).toHaveLength(LARGO_MAXIMO_DEL_NOMBRE_DE_ARCHIVO);
    expect(salida.endsWith(".pdf")).toBe(true);
    const justo = `${"a".repeat(LARGO_MAXIMO_DEL_NOMBRE_DE_ARCHIVO - 4)}.pdf`;
    expect(nombreDeArchivoParaMostrar(justo, "application/pdf")).toBe(justo);
    const uno = nombreDeArchivoParaMostrar(`${justo}x`, "application/pdf");
    expect(Array.from(uno)).toHaveLength(LARGO_MAXIMO_DEL_NOMBRE_DE_ARCHIVO);
    expect(uno.endsWith(".pdfx")).toBe(true);
  });

  it("es idempotente: normalizar lo ya normalizado no cambia nada", () => {
    for (const n of ["Factura_1 (2).pdf", "a b.png", "😀x.pdf", `${"ñ".repeat(200)}.jpg`]) {
      const una = nombreDeArchivoParaMostrar(n, "application/pdf");
      expect(nombreDeArchivoParaMostrar(una, "application/pdf")).toBe(una);
    }
  });
});

describe("datos de la subida", () => {
  const base = {
    nombre: "Factura.pdf",
    tipo: "application/pdf",
    tamanoEnBytes: 2048,
    huellaSha256: H,
  };
  it("acepta lo bien formado y normaliza la huella", () => {
    const r = datosDeLaSubidaDesdeEntrada({ ...base, huellaSha256: ` ${"A".repeat(64)} ` });
    expect(r).toEqual({
      ok: true,
      valor: {
        nombre: "Factura.pdf",
        tipo: "application/pdf",
        tamanoEnBytes: 2048,
        huellaSha256: H,
      },
    });
  });
  it("rechaza tipo, tamaño y huella, en ese orden, y acepta los límites exactos", () => {
    expect(
      datosDeLaSubidaDesdeEntrada({
        ...base,
        tipo: "text/html",
        tamanoEnBytes: 0,
        huellaSha256: "x",
      }),
    ).toEqual({ ok: false, error: "ARCHIVO_TIPO_NO_ADMITIDO" });
    expect(datosDeLaSubidaDesdeEntrada({ ...base, tamanoEnBytes: 0, huellaSha256: "x" })).toEqual({
      ok: false,
      error: "ARCHIVO_TAMANO_INVALIDO",
    });
    expect(datosDeLaSubidaDesdeEntrada({ ...base, huellaSha256: "x" })).toEqual({
      ok: false,
      error: "ARCHIVO_HUELLA_INVALIDA",
    });
    expect(datosDeLaSubidaDesdeEntrada({ ...base, tamanoEnBytes: 10 * 1024 * 1024 }).ok).toBe(true);
    expect(datosDeLaSubidaDesdeEntrada({ ...base, tamanoEnBytes: 10 * 1024 * 1024 + 1 }).ok).toBe(
      false,
    );
    expect(datosDeLaSubidaDesdeEntrada({ ...base, tamanoEnBytes: 1 }).ok).toBe(true);
    for (const t of [1.5, -1, Number.NaN, Number.POSITIVE_INFINITY])
      expect(datosDeLaSubidaDesdeEntrada({ ...base, tamanoEnBytes: t }).ok).toBe(false);
  });
  it("los tipos son PDF, JPG y PNG y nada más", () => {
    expect(["application/pdf", "image/jpeg", "image/png"].every(esTipoDeArchivo)).toBe(true);
    expect(
      ["image/heic", "image/gif", "application/zip", "", "APPLICATION/PDF"].some(esTipoDeArchivo),
    ).toBe(false);
  });
});

describe("claves del objeto", () => {
  it("llevan la empresa y el id", () => {
    expect(clavePendienteDe("e", "s")).toBe("pendientes/e/s");
    expect(claveDefinitivaDe("e", "a")).toBe("archivos/e/a");
  });
});

describe("bordes del nombre", () => {
  it("espacios al borde y repetidos se colapsan; varios + o - iniciales y el blanco que sigue se sacan", () => {
    expect(nombreDeArchivoParaMostrar("  a   b.pdf  ", "application/pdf")).toBe("a b.pdf");
    expect(nombreDeArchivoParaMostrar("+-  - nota.pdf", "application/pdf")).toBe("- nota.pdf");
    expect(nombreDeArchivoParaMostrar("a-b+c.pdf", "application/pdf")).toBe("a-b+c.pdf");
  });

  it("recorta: sin extensión corta parejo; una «extensión» de más de cinco no se conserva; no deja blanco antes de la extensión", () => {
    const max = LARGO_MAXIMO_DEL_NOMBRE_DE_ARCHIVO;
    expect(nombreDeArchivoParaMostrar("a".repeat(max + 10), "application/pdf")).toBe(
      "a".repeat(max),
    );
    expect(nombreDeArchivoParaMostrar(`${"a".repeat(max)}.abcdef`, "application/pdf")).toBe(
      "a".repeat(max),
    );
    expect(nombreDeArchivoParaMostrar(`${"a".repeat(max)}.ab`, "application/pdf")).toBe(
      `${"a".repeat(max - 3)}.ab`,
    );
    expect(
      nombreDeArchivoParaMostrar(`${"a".repeat(max - 5)} ${"b".repeat(20)}.pdf`, "application/pdf"),
    ).toBe(`${"a".repeat(max - 5)}.pdf`);
    // La extensión es la del final, no un punto del medio.
    expect(nombreDeArchivoParaMostrar(`x.y ${"a".repeat(max)}`, "application/pdf")).toHaveLength(
      max,
    );
  });

  it("la huella es exactamente 64 hexadecimales", () => {
    const con = (huellaSha256: string) =>
      datosDeLaSubidaDesdeEntrada({
        nombre: "a.pdf",
        tipo: "application/pdf",
        tamanoEnBytes: 1,
        huellaSha256,
      }).ok;
    expect(con(H)).toBe(true);
    expect(con(`${H}a`)).toBe(false);
    expect(con(`z${H}`)).toBe(false);
    expect(con(`${H.slice(1)}g`)).toBe(false);
  });
});
