import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../../pruebas/ayudas";
import { FormularioDeExportarMovimientos } from "./FormularioDeExportarMovimientos.cliente";

/** El período de los movimientos a Excel en Chromium: un formulario GET a la descarga, con «Desde», «Hasta» y «Exportar»; accesible. */
describe("FormularioDeExportarMovimientos", () => {
  it("envía por GET a la descarga las dos fechas con sus nombres", async () => {
    await render(
      <FormularioDeExportarMovimientos
        textos={{ desde: "Desde", hasta: "Hasta", exportar: "Exportar" }}
      />,
    );
    // Plegado: las fechas no se ven hasta tocar «Exportar», para que no parezcan un filtro de la lista.
    await expect.element(page.getByLabelText("Desde")).not.toBeVisible();
    await page.getByText("Exportar", { exact: true }).first().click();
    const boton = page.getByRole("button", { name: "Exportar" });
    // Sin las dos fechas no se puede exportar.
    await expect.element(boton).toBeDisabled();
    await page.getByLabelText("Desde").fill("2026-11-01");
    await expect.element(boton).toBeDisabled();
    await page.getByLabelText("Hasta").fill("2026-11-30");
    await expect.element(boton).toBeEnabled();
    await expect.element(boton).toHaveAttribute("type", "submit");
    const formulario = boton.element().closest("form") as HTMLFormElement;
    expect(formulario.method).toBe("get");
    expect(new URL(formulario.action).pathname).toBe("/stock/movimientos/exportar");
    expect(new URLSearchParams(new FormData(formulario) as never).toString()).toBe(
      "desde=2026-11-01&hasta=2026-11-30",
    );
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});
