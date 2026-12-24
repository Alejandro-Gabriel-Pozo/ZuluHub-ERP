import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { fixture } from "../../test/utilidades/imagenes";
import type { DocumentoDePresupuesto } from "../modulos/presupuestos/publico";
import { armarPdfDePresupuesto, hojaDelPresupuesto } from "./pdf-de-presupuesto-web";

/** El PDF del presupuesto, de punta a punta con la librería real: qué dice (y qué NO dice), los formatos y que los mismos datos dan los mismos bytes. Todo INVENTADO. */

// Un PNG real de 1x1, para que la librería lo dibuje.
const PNG = new Uint8Array(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  ),
);
const renglon = {
  fecha: "2027-03-07",
  descripcion: "Menú completo",
  cantidad: "2.000",
  precioUnitario: "100.50",
  descuento: "10.0000",
  alicuota: "10.5",
  importe: "180.90",
};
const documento = (cambios: Partial<DocumentoDePresupuesto> = {}): DocumentoDePresupuesto => ({
  numero: 7,
  cliente: "Organismo de Ejemplo",
  titulo: "Cena de fin de año",
  subtitulo: null,
  destinatario: "Delegación",
  servicioDesde: "2027-03-07",
  servicioHasta: "2027-03-08",
  validezHasta: "2027-01-31",
  total: "180.90",
  secciones: [{ titulo: "Restaurante", descripcion: "Salón principal", renglones: [renglon] }],
  membrete: {
    razonSocial: "Hostería de Prueba SRL",
    cuit: "30123456781",
    domicilio: null,
    telefono: "0000 000000",
    correo: "cuentas@ejemplo.test",
    web: null,
    logoUrl: null,
  },
  plantilla: {
    banco: "Banco de Prueba",
    tipoDeCuenta: null,
    cbu: "0000123200000000456780",
    alias: null,
    firmante: "Persona de Prueba",
    cargo: "Gerencia",
    titular: "Hostería de Prueba SRL",
  },
  logo: PNG,
  firma: PNG,
  // 02:00 UTC del 23 todavía es el 22 en Argentina.
  emitidoEn: new Date("2026-12-23T02:00:00Z"),
  creadoEn: new Date("2026-12-23T02:00:00Z"),
  ...cambios,
});

/** El texto que se dibuja: se descomprimen los flujos y se juntan las cadenas hexadecimales de cada `TJ`. */
function textoDelPdf(bytes: Uint8Array): string {
  const crudo = Buffer.from(bytes).toString("latin1");
  const flujos = [...crudo.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => {
    try {
      return inflateSync(Buffer.from(m[1] ?? "", "latin1")).toString("latin1");
    } catch {
      return "";
    }
  });
  return flujos
    .flatMap((f) => [...f.matchAll(/\[([^\]]*)\] TJ/g)])
    .map((tj) =>
      [...(tj[1] ?? "").matchAll(/<([0-9a-f]*)>/g)]
        .map((h) => Buffer.from(h[1] ?? "", "hex").toString("latin1"))
        .join(""),
    )
    .join("\n");
}

describe("la hoja del presupuesto", () => {
  it("formatea importes, cantidades, descuento, IVA y el día de Argentina en que se emitió", () => {
    const h = hojaDelPresupuesto(documento());
    expect(h.secciones[0]!.renglones[0]).toEqual([
      "07/03/2027",
      "Menú completo",
      "2",
      expect.stringContaining("100,50"),
      "10",
      "IVA 10,5 %",
      expect.stringContaining("180,90"),
    ]);
    expect(h.firma?.emitido).toBe("emitido el 22/12/2026");
    expect(h.marca).toBeNull();
    expect(h.secciones[0]!.subtotal.valor).toContain("180,90");
  });

  it("un precio con más de dos decimales se escribe entero, con coma", () => {
    const h = hojaDelPresupuesto(
      documento({
        secciones: [
          { titulo: "S", descripcion: null, renglones: [{ ...renglon, precioUnitario: "0.125" }] },
        ],
      }),
    );
    expect(h.secciones[0]!.renglones[0]![3]).toBe("0,125");
  });

  it("el borrador lleva su marca y ninguna firma; sin datos de banco no hay bloque", () => {
    const h = hojaDelPresupuesto(
      documento({
        emitidoEn: null,
        firma: null,
        plantilla: { ...documento().plantilla, banco: null, cbu: null },
      }),
    );
    expect(h.marca).toBe("BORRADOR – sin firma");
    expect(h.firma).toBeNull();
    expect(h.bancarios).toBeNull();
  });

  it.each([
    ["EXENTO", "Exento"],
    ["NO_GRAVADO", "No gravado"],
    [null, ""],
  ])("la alícuota %s se escribe «%s»", (alicuota, esperado) => {
    const h = hojaDelPresupuesto(
      documento({
        secciones: [{ titulo: "S", descripcion: null, renglones: [{ ...renglon, alicuota }] }],
      }),
    );
    expect(h.secciones[0]!.renglones[0]![5]).toBe(esperado);
  });
});

describe("el PDF", () => {
  it("dice lo guardado y los datos de la plantilla, sin ningún aviso sobre la firma", async () => {
    const texto = textoDelPdf(await armarPdfDePresupuesto(documento()));
    for (const parte of [
      "PRESUPUESTO",
      "Organismo de Ejemplo",
      "DATOS BANCARIOS",
      "0000123200000000456780",
      "Titular de la cuenta",
      "30-12345678-1",
      "Persona de Prueba",
      "emitido el 22/12/2026",
    ]) {
      expect(texto).toContain(parte);
    }
    expect(texto).not.toMatch(/firma digital|valor legal|BORRADOR/i);
  });

  it.each(["logo-pedernal-a-piedra.png", "logo-pedernal-a-piedra.jpg", "logo-pedernal-b-p.png"])(
    "con el logo %s lo dibuja una vez, antes de quien emite",
    async (nombre) => {
      // Sin la firma, la única imagen de la hoja es el logo.
      const sinLogo = documento({ emitidoEn: null, firma: null, logo: null });
      const imagenes = async (d: DocumentoDePresupuesto) =>
        Buffer.from(await armarPdfDePresupuesto(d))
          .toString("latin1")
          .split("/Subtype /Image").length - 1;
      expect(await imagenes(sinLogo)).toBe(0);
      expect(await imagenes({ ...sinLogo, logo: fixture("activos", nombre) })).toBeGreaterThan(0);
      const h = hojaDelPresupuesto(documento());
      expect(h.emisor.map((x) => x.rotulo)).toEqual(["Razón social", "CUIT"]);
    },
  );

  it("los mismos datos dan los mismos bytes", async () => {
    expect(await armarPdfDePresupuesto(documento())).toEqual(
      await armarPdfDePresupuesto(documento()),
    );
  });

  it("con muchos renglones sigue en otra página repitiendo las columnas y el pie", async () => {
    const muchos = Array.from({ length: 120 }, (_, i) => ({
      ...renglon,
      descripcion: `Renglón ${i}`,
    }));
    const bytes = await armarPdfDePresupuesto(
      documento({ secciones: [{ titulo: "S", descripcion: null, renglones: muchos }] }),
    );
    // Cada página es un objeto «/Type /Page» (la raíz es «/Pages»).
    const paginas = Buffer.from(bytes).toString("latin1").split("/Type /Page\n").length - 1;
    const texto = textoDelPdf(bytes);
    expect(paginas).toBeGreaterThan(1);
    expect(texto.match(/Teléfono: 0000 000000/g)).toHaveLength(paginas);
    expect((texto.match(/Cantidad/g) ?? []).length).toBeGreaterThan(1);
    expect(texto).toContain("Renglón 119");
  });

  it("una imagen rota o un carácter sin glifo cortan: no sale un PDF a medias", async () => {
    await expect(
      armarPdfDePresupuesto(documento({ logo: new Uint8Array([1, 2, 3]) })),
    ).rejects.toThrow();
    await expect(armarPdfDePresupuesto(documento({ cliente: "Ana 😀" }))).rejects.toThrow();
  });
});
