import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import {
  accionDeImprimirDelDetalle,
  armarElDetalle,
  type DetalleParaMostrar,
} from "./modelo-del-detalle";
import { PantallaDeDetalleDeComprobante } from "./PantallaDeDetalleDeComprobante";

/**
 * El detalle de un comprobante en Chromium con el viewport del celular: axe sin violaciones (contraste incluido) y los
 * criterios de legibilidad del dueño: nada por debajo de 16 px, base de 18 px, importes de 18 px con peso 600 o más y el
 * total final de 22 px o más, sin desborde lateral.
 */
const autorizada: DetalleParaMostrar = {
  tipo: "FACTURA_B",
  estado: "AUTORIZADO",
  numero: "00001-00001234",
  fechaEmision: "2026-10-14",
  cae: "74123456789012",
  caeVence: "2026-10-24",
  importes: { total: "9000.00" },
  renglones: [
    {
      descripcion:
        "Medialunas (docena) con una descripción larga para probar el corte de línea en el celular",
      cantidad: "2.0000",
      precioUnitario: "4500.000000",
      alicuota: "21",
      importe: "9000.00",
    },
  ],
  emisor: { puntoDeVentaNumero: 1 },
  receptor: { nombre: "Panadería Sol SRL", documento: { tipo: "CUIT", numero: "30712345678" } },
  asociado: null,
  motivoDeDescarte: null,
  notasQueLoCitan: [
    {
      id: "n1",
      tipo: "NOTA_CREDITO_B",
      numero: "00001-00000045",
      total: "4500.00",
      estado: "AUTORIZADO",
    },
  ],
  acreditado: "4500.00",
  acreditacion: "PARCIAL",
  ultimoIntento: null,
};

const rechazada: DetalleParaMostrar = {
  ...autorizada,
  estado: "RECHAZADO",
  numero: null,
  fechaEmision: null,
  acreditacion: null,
  ultimoIntento: { mensajes: [{ clave: "fiscal.arca.receptor_para_a" }] },
};

const tamano = (el: Element): number => Number.parseFloat(getComputedStyle(el).fontSize);

function ancho(el: Element | null): number {
  return el === null ? 0 : el.getBoundingClientRect().width;
}

describe("detalle de un comprobante en el celular", () => {
  it.each([
    ["autorizada con notas", autorizada],
    ["rechazada", rechazada],
  ])("%s: sin violaciones de accesibilidad y sin letra de menos de 16 px", async (_n, detalle) => {
    // El h1 lo pone el armazón (con el título real); el cuerpo arranca en h2.
    await render(
      <>
        <h1>Título de la pantalla</h1>
        <PantallaDeDetalleDeComprobante detalle={detalle} />
      </>,
    );
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    expect(document.body.querySelectorAll("h1")).toHaveLength(1);
    const chicos: string[] = [];
    for (const el of document.body.querySelectorAll<HTMLElement>("*")) {
      const tieneTexto = [...el.childNodes].some(
        (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== "",
      );
      if (tieneTexto && tamano(el) < 16) chicos.push(`${el.tagName} ${tamano(el)}px`);
    }
    expect(chicos).toEqual([]);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    expect(document.body.querySelectorAll("button, a[href]")).toHaveLength(0);
  });

  it("importes de 18 px con peso 600 o más y total final de 22 px o más", async () => {
    await render(<PantallaDeDetalleDeComprobante detalle={autorizada} />);
    const importes = [...document.body.querySelectorAll<HTMLElement>("span, p")].filter(
      (el) => /^\$\s/.test(el.textContent ?? "") && el.children.length === 0,
    );
    expect(importes.length).toBeGreaterThanOrEqual(3);
    for (const el of importes) {
      expect(tamano(el), el.textContent ?? "").toBeGreaterThanOrEqual(18);
      expect(Number(getComputedStyle(el).fontWeight), el.textContent ?? "").toBeGreaterThanOrEqual(
        600,
      );
    }
    const total = [...document.body.querySelectorAll<HTMLElement>("p")].find((p) =>
      (p.textContent ?? "").startsWith("Total"),
    );
    expect(total).toBeDefined();
    expect(tamano(total as HTMLElement)).toBeGreaterThanOrEqual(22);
    expect(ancho(document.body.querySelector("article"))).toBeLessThanOrEqual(window.innerWidth);
  });

  it("dos mensajes de ARCA con el mismo texto se ven los dos y React no avisa de claves repetidas", async () => {
    // Los códigos 10242 y 10243 se traducen al mismo texto: una clave que sea solo el texto se repetiría.
    const avisos = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await render(
        <PantallaDeDetalleDeComprobante
          detalle={{
            ...rechazada,
            ultimoIntento: {
              mensajes: [
                { clave: "fiscal.arca.receptor_para_a" },
                { clave: "fiscal.arca.receptor_para_a" },
              ],
            },
          }}
        />,
      );
      const iguales = [...document.body.querySelectorAll("p")].filter((p) =>
        (p.textContent ?? "").includes("CUIT"),
      );
      expect(iguales).toHaveLength(2);
      expect(avisos.mock.calls.flat().join(" ")).not.toMatch(/same key|unique "key"/i);
    } finally {
      avisos.mockRestore();
    }
  });

  it.each([
    ["autorizada", autorizada, true],
    ["rechazada", rechazada, false],
  ] as const)(
    "«Imprimir» (D-97): %s, se ofrece solo si está Autorizada; el enlace es accesible y se toca (44 px)",
    async (_n, detalle, seOfrece) => {
      await render(
        <>
          <h1>Título de la pantalla</h1>
          <PantallaDeDetalleDeComprobante
            detalle={detalle}
            imprimir={accionDeImprimirDelDetalle({}, { id: "c1", estado: detalle.estado })}
          />
        </>,
      );
      const enlaces = [...document.body.querySelectorAll<HTMLAnchorElement>("a[href]")];
      expect(enlaces.map((a) => a.textContent)).toEqual(seOfrece ? ["Imprimir"] : []);
      expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
      for (const a of enlaces) {
        expect(a.getAttribute("href")).toBe("/facturacion/comprobantes/c1/imprimir");
        expect(a.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
        expect(tamano(a)).toBeGreaterThanOrEqual(16);
      }
    },
  );
});

describe("«Requiere revisión» con la numeración ya libre", () => {
  it("no dice que el punto de venta quedó bloqueado; bloqueada, sí", () => {
    const lineas = (estado: "LIBRE" | "BLOQUEADA") =>
      armarElDetalle({ ...autorizada, estado: "CONFLICTO", serie: { estado } }, {}).aviso?.lineas;
    expect(lineas("BLOQUEADA")).toEqual(["El punto de venta quedó bloqueado hasta resincronizar."]);
    expect(lineas("LIBRE")).toEqual([]);
  });
});
