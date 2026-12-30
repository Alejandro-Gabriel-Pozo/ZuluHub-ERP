import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { type Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { PantallaDeVentaRapida } from "./PantallaDeVentaRapida.cliente";
import { textosDeLaVenta, type ProductoDeLaVenta } from "./modelo-de-venta-rapida";
import { type CotizacionDeLaVenta } from "./modelo-de-la-cuenta";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

/**
 * La venta rápida en una COMPUTADORA (DEC-VEN-111; 1440 x 900): los productos en tantas columnas como entren y la cuenta fija a la derecha, siempre a la vista, sin «Ver cuenta». El resto de las pruebas
 * corre en el celular de siempre (390 x 844), donde la cuenta se abre con «Ver cuenta».
 */
const base = {
  codigo: null,
  codigoDeBarras: null,
  seccionId: "comer",
  unidadDeVentaId: "UNIDAD",
  pasoMinimo: "1.0000",
  porcionesOfrecidas: [],
  variante: null,
  grupos: [],
  familia: null,
  nombreEnLaFamilia: null,
  posicionEnLaFamilia: null,
} as const;
const productos: readonly ProductoDeLaVenta[] = [
  "Medialuna",
  "Tostado",
  "Alfajor",
  "Budín",
  "Café",
  "Cortado",
  "Gaseosa",
  "Agua",
].map((nombre, i) => ({
  ...base,
  id: `p${String(i)}`,
  nombre,
  precio: { tipo: "BASE", importe: "800.00" },
}));

const ok = (monto: string): Respuesta<CotizacionDeLaVenta> => ({
  ok: true,
  dato: {
    total: { moneda: "ARS", monto },
    lineas: [{ precioUnitario: { moneda: "ARS", monto }, importe: { moneda: "ARS", monto } }],
  },
});

describe("VentaRapida en una computadora", () => {
  beforeAll(async () => {
    await page.viewport(1440, 900);
  });
  afterAll(async () => {
    await page.viewport(390, 844);
  });

  it("la cuenta va al costado sin tocar nada, «Ver cuenta» no se ofrece y la grilla usa más de dos columnas", async () => {
    await render(
      <PantallaDeVentaRapida
        secciones={[{ id: "comer", nombre: "Para comer" }]}
        productos={productos}
        textos={textosDeLaVenta()}
        cotizar={vi.fn(() => Promise.resolve(ok("800.00")))}
      />,
    );
    await expect.element(page.getByText("La cuenta está vacía")).toBeVisible();
    // «Ver cuenta» no se dibuja (queda fuera del árbol de accesibilidad): se mira el elemento.
    const verCuenta = document.querySelector('[aria-controls="cuenta-de-la-venta"]');
    expect(verCuenta).not.toBeNull();
    expect(getComputedStyle(verCuenta ?? document.body).display).toBe("none");
    // La grilla de la sección es la primera lista de la pantalla.
    const grilla = document.querySelector("section ul");
    expect(grilla).not.toBeNull();
    const columnas = getComputedStyle(grilla ?? document.body)
      .gridTemplateColumns.split(" ")
      .filter((c) => c !== "");
    expect(columnas.length).toBeGreaterThan(2);
    await userEvent.click(page.getByRole("button", { name: /^Medialuna/ }));
    await expect.element(page.getByRole("button", { name: "Sumar uno" })).toBeVisible();
    await expect.element(page.getByText("1 Medialuna")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});
