import { describe, expect, it } from "vitest";
import { TOPE_DE_BYTES_DE_ARCHIVO_DE_FORMULARIO } from "../../../primitivas/archivos/tope-de-formulario";
import { nombreDeDescarga, tipoDeDocumentoDe } from "./referencia";

/** El tipo del archivo sale de sus bytes y el tope es exacto. Todo inventado. */
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPG = [0xff, 0xd8, 0xff];
const conInicio = (inicio: readonly number[], largo = 20) => {
  const bytes = new Uint8Array(largo);
  bytes.set(inicio.slice(0, largo));
  return bytes;
};

describe("el archivo de una orden de compra o expediente", () => {
  it.each([
    [PDF, "application/pdf"],
    [PNG, "image/png"],
    [JPG, "image/jpeg"],
  ])("%j es %s", (inicio, tipo) => {
    expect(tipoDeDocumentoDe(conInicio(inicio))).toEqual({ ok: true, valor: tipo });
  });

  it("el tope es exacto", () => {
    expect(tipoDeDocumentoDe(conInicio(PDF, TOPE_DE_BYTES_DE_ARCHIVO_DE_FORMULARIO)).ok).toBe(true);
    expect(tipoDeDocumentoDe(conInicio(PDF, TOPE_DE_BYTES_DE_ARCHIVO_DE_FORMULARIO + 1)).ok).toBe(
      false,
    );
  });

  it.each([
    ["vacío", new Uint8Array()],
    ["un PDF cortado", conInicio(PDF, 4)],
    ["un ZIP o un Word", conInicio([0x50, 0x4b, 0x03, 0x04])],
    ["un HTML", new TextEncoder().encode("<html><script>")],
  ])("rechaza %s", (_caso, bytes) => {
    expect(tipoDeDocumentoDe(bytes)).toEqual({ ok: false, error: "ARCHIVO_INVALIDO" });
  });

  it("se baja con el nombre que pone el sistema", () => {
    expect(nombreDeDescarga("ORDEN_DE_COMPRA", 7, "application/pdf")).toBe("Orden-de-compra-7.pdf");
    expect(nombreDeDescarga("EXPEDIENTE", 12, "image/jpeg")).toBe("Expediente-12.jpg");
    expect(nombreDeDescarga("EXPEDIENTE", 12, "image/png")).toBe("Expediente-12.png");
  });
});
