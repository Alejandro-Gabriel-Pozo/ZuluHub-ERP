import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { FormularioDeExportarLaCaja } from "./FormularioDeExportarLaCaja.cliente";

/** «Exportar» de la caja del día en Chromium: plegado, con la fecha de la jornada que se ve, apagado sin fecha y enviado por GET a la descarga; accesible. */
describe("FormularioDeExportarLaCaja", () => {
  it("empieza con la jornada que se ve, se puede cambiar y sin fecha no exporta", async () => {
    await render(
      <FormularioDeExportarLaCaja
        fecha="2026-12-30"
        textos={{ fecha: "Fecha", exportar: "Exportar" }}
      />,
    );
    await expect.element(page.getByLabelText("Fecha")).not.toBeVisible();
    await page.getByText("Exportar", { exact: true }).first().click();
    const campo = page.getByLabelText("Fecha");
    await expect.element(campo).toHaveValue("2026-12-30");
    const boton = page.getByRole("button", { name: "Exportar" });
    await expect.element(boton).toBeEnabled();
    const formulario = boton.element().closest("form") as HTMLFormElement;
    expect(formulario.method).toBe("get");
    expect(new URL(formulario.action).pathname).toBe("/caja/cierre-del-dia/exportar");
    await campo.fill("");
    await expect.element(boton).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});
