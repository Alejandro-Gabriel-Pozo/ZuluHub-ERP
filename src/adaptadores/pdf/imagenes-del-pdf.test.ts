import { describe, expect, it } from "vitest";
import { fixture } from "../../../test/utilidades/imagenes";
import { generarPdfDelPresupuesto, type HojaDePresupuesto } from "./pdf-del-presupuesto";

// Un PNG real de 1x1 con transparencia. Todo INVENTADO.
const CHICO = new Uint8Array(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  ),
);
const GRANDE = fixture("activos", "apple-180-rgba.png");

const hoja = (logo: Uint8Array, imagen: Uint8Array): HojaDePresupuesto => ({
  titulo: "Presupuesto de prueba",
  marca: null,
  logo,
  emisor: [],
  datos: [],
  columnas: ["Fecha"],
  secciones: [],
  total: { rotulo: "Total", valor: "1,00" },
  bancarios: null,
  firma: { imagen, nombre: "Persona de Prueba", cargo: "Gerencia", emitido: "emitido" },
  pie: [],
  creadoEn: new Date("2026-12-23T02:00:00Z"),
});

/** Los anchos de las imágenes (sin sus máscaras), en el orden en que quedaron ESCRITAS en el archivo. */
const anchosEscritos = (bytes: Uint8Array): number[] =>
  [
    ...Buffer.from(bytes)
      .toString("latin1")
      .matchAll(/\/Width (\d+)\n[^>]*?\/SMask/g),
  ].map((m) => Number(m[1]));

describe("las imágenes del PDF", () => {
  it("quedan escritas en el orden en que se piden, aunque la primera tarde más en descomprimirse", async () => {
    expect(anchosEscritos(await generarPdfDelPresupuesto(hoja(GRANDE, CHICO)))).toEqual([180, 1]);
    expect(anchosEscritos(await generarPdfDelPresupuesto(hoja(CHICO, GRANDE)))).toEqual([1, 180]);
  });

  it("dos imágenes iguales dan los mismos bytes en muchas corridas seguidas y a la vez", async () => {
    const generar = () => generarPdfDelPresupuesto(hoja(CHICO, CHICO));
    const primero = Buffer.from(await generar());
    const juntos = await Promise.all(Array.from({ length: 300 }, generar));
    expect(juntos.filter((b) => !primero.equals(Buffer.from(b)))).toHaveLength(0);
  });

  it("un PNG con los datos rotos rechaza la generación, sin voltear el proceso", async () => {
    const roto = Uint8Array.from(CHICO);
    roto.fill(0xff, roto.indexOf(0x49, 30) + 4, roto.indexOf(0x49, 30) + 12);
    await expect(generarPdfDelPresupuesto(hoja(roto, CHICO))).rejects.toThrow();
  });
});
