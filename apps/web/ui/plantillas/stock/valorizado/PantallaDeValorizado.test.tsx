import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../../pruebas/ayudas";
import { armarElValorizado } from "./modelo-de-valorizado";
import { PantallaDeValorizado } from "./PantallaDeValorizado";

const textos = {
  depositos: "Depósitos",
  total: "Total",
  existencia: "Existencia",
  costoPorUnidad: "Costo por unidad",
  valor: "Valor",
  sinCosto: "Sin costo",
  siguiente: "Siguiente",
} as const;
const D1 = "22222222-2222-4222-8222-222222222222";
const vista = (paresSinCosto: number) =>
  armarElValorizado({
    depositos: [{ id: D1, nombre: "Salón" }],
    depositoId: D1,
    valorTotal: "1250.00",
    paresConUnidadesSinCosto: paresSinCosto,
    filas: [
      {
        articuloId: "a1",
        nombre: "Queso",
        unidadId: "KG",
        existencia: "10.0000",
        costoUnitario: "125.000000",
        valor: "1250.00",
        cantidadSinCosto: "0.0000",
      },
      {
        articuloId: "a2",
        nombre: "Harina",
        unidadId: "KG",
        existencia: "4.0000",
        costoUnitario: null,
        valor: null,
        cantidadSinCosto: "4.0000",
      },
    ],
    siguiente: "cursor",
  });

/** «Valorizado» en Chromium (DEC-STK-009): total, costo y valor de lo que tiene costo; «Sin costo» y sin importes en lo que no; accesible. */
describe("PantallaDeValorizado", () => {
  it("muestra el total, el costo y el valor del artículo con costo y marca aparte el que no lo tiene", async () => {
    await render(<PantallaDeValorizado vista={vista(1)} textos={textos} exportar={null} />);
    await expect.element(page.getByText("$ 1.250,00").first()).toBeVisible();
    await expect.element(page.getByText("$ 125,00")).toBeVisible();
    await expect.element(page.getByText("Queso")).toBeVisible();
    await expect.element(page.getByText("Harina")).toBeVisible();
    // «Sin costo» aparece en el total (no lo incluye) y en el artículo sin costo.
    expect(page.getByText("Sin costo").elements()).toHaveLength(2);
    // El artículo sin costo no muestra un costo ni un valor en cero.
    expect(page.getByText("Costo por unidad").elements()).toHaveLength(1);
    expect(page.getByText("$ 0,00").elements()).toHaveLength(0);
    await expect
      .element(page.getByRole("link", { name: "Siguiente" }))
      .toHaveAttribute("href", `/stock/valorizado?deposito=${D1}&despues=cursor`);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("con todo valorizado el total no lleva «Sin costo»", async () => {
    const solo = armarElValorizado({
      depositos: [{ id: D1, nombre: "Salón" }],
      depositoId: D1,
      valorTotal: "10.00",
      paresConUnidadesSinCosto: 0,
      filas: [],
      siguiente: null,
    });
    await render(<PantallaDeValorizado vista={solo} textos={textos} exportar={null} />);
    expect(page.getByText("Sin costo").elements()).toHaveLength(0);
  });

  it("«Exportar» es un enlace a la descarga solo cuando hay permiso", async () => {
    await render(
      <PantallaDeValorizado
        vista={vista(0)}
        textos={textos}
        exportar={{ href: "/stock/valorizado/exportar", texto: "Exportar" }}
      />,
    );
    await expect
      .element(page.getByRole("link", { name: "Exportar" }))
      .toHaveAttribute("href", "/stock/valorizado/exportar");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});
