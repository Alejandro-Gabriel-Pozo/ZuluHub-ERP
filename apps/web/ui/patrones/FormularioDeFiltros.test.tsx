import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../pruebas/ayudas";
import { FormularioDeFiltros } from "./FormularioDeFiltros";

/** El esqueleto de los filtros en Chromium: un formulario GET hacia la lista, con los campos que le pasan y el botón de envío al final; accesible. */
describe("FormularioDeFiltros", () => {
  it("es un formulario GET hacia la lista, con sus campos y un botón de envío", async () => {
    await render(
      <FormularioDeFiltros accion="/lista" aplicar="Aplicar filtros" buscador>
        <p>Un campo de la lista</p>
      </FormularioDeFiltros>,
    );
    const formulario = page.getByRole("search");
    await expect.element(formulario).toHaveAttribute("method", "get");
    await expect.element(formulario).toHaveAttribute("action", "/lista");
    await expect
      .element(page.getByRole("button", { name: "Aplicar filtros" }))
      .toHaveAttribute("type", "submit");
    await expect.element(page.getByText("Un campo de la lista")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin «buscador» no se anuncia como búsqueda", async () => {
    await render(
      <FormularioDeFiltros accion="/lista" aplicar="Aplicar filtros">
        <p>Sin campos</p>
      </FormularioDeFiltros>,
    );
    expect(page.getByRole("search").elements()).toHaveLength(0);
    await expect.element(page.getByRole("button", { name: "Aplicar filtros" })).toBeVisible();
  });

  it("el botón es el primario si no se pide otra cosa, y secundario cuando se pide", async () => {
    await render(
      <FormularioDeFiltros accion="/lista" aplicar="Aplicar filtros">
        <p>Sin campos</p>
      </FormularioDeFiltros>,
    );
    await expect
      .element(page.getByRole("button", { name: "Aplicar filtros" }))
      .toHaveAttribute("data-variante", "primaria");
    await render(
      <FormularioDeFiltros accion="/lista" aplicar="Filtrar" variante="secundaria">
        <p>Sin campos</p>
      </FormularioDeFiltros>,
    );
    await expect
      .element(page.getByRole("button", { name: "Filtrar" }))
      .toHaveAttribute("data-variante", "secundaria");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});
