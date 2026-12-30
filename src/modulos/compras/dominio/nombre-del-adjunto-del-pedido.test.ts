import { describe, expect, it } from "vitest";
import { nombresDeLosAdjuntos, type ArchivoANombrar } from "./nombre-del-adjunto-del-pedido";

const UNO: ArchivoANombrar = {
  proveedor: "Almacén Los Ceibos SRL",
  factura: "A 0005-00001187",
  sucursales: ["Centro"],
  tipo: "application/pdf",
  original: "foto.pdf",
};

describe("el nombre de los archivos del correo del pedido", () => {
  it("proveedor, número y sucursal; dos sucursales con «y»; más, «Varias sucursales»", () => {
    expect(
      nombresDeLosAdjuntos([
        UNO,
        { ...UNO, factura: "A 0005-00001190", sucursales: ["Centro", "Lago"] },
        { ...UNO, factura: "A 0005-00001191", sucursales: ["Centro", "Lago", "Norte"] },
      ]),
    ).toEqual([
      "Almacén Los Ceibos SRL - A 0005-00001187 - Centro.pdf",
      "Almacén Los Ceibos SRL - A 0005-00001190 - Centro y Lago.pdf",
      "Almacén Los Ceibos SRL - A 0005-00001191 - Varias sucursales.pdf",
    ]);
  });

  it("la extensión sale del tipo real; dos archivos de una factura no se pisan", () => {
    expect(nombresDeLosAdjuntos([UNO, UNO, { ...UNO, tipo: "image/jpeg" }])).toEqual([
      "Almacén Los Ceibos SRL - A 0005-00001187 - Centro.pdf",
      "Almacén Los Ceibos SRL - A 0005-00001187 - Centro (2).pdf",
      "Almacén Los Ceibos SRL - A 0005-00001187 - Centro.jpg",
    ]);
  });

  it("sin barras ni saltos de línea; un tipo desconocido conserva el nombre original", () => {
    const [con] = nombresDeLosAdjuntos([{ ...UNO, proveedor: "A/B\\C\nD" }]);
    expect(con).not.toMatch(/[\\/\n]/);
    expect(nombresDeLosAdjuntos([{ ...UNO, tipo: "" }])).toEqual(["foto.pdf"]);
  });

  it("nombres larguísimos repetidos terminan, entran en el tope y siguen siendo distintos", () => {
    const largo = { ...UNO, sucursales: ["S".repeat(200)] };
    const nombres = nombresDeLosAdjuntos([largo, largo, largo]);
    expect(new Set(nombres).size).toBe(3);
    for (const n of nombres) {
      expect(Array.from(n).length).toBeLessThanOrEqual(140);
      expect(n.endsWith(".pdf")).toBe(true);
    }
  });
});
