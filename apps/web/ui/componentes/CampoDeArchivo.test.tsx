import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../pruebas/ayudas";
import { CampoDeArchivo } from "./CampoDeArchivo";

describe("CampoDeArchivo", () => {
  it("la etiqueta es visible y nombra al selector; elegir un archivo lo entrega, sin leerlo", async () => {
    const alElegir = vi.fn<(archivo: File | null) => void>();
    await render(
      <CampoDeArchivo
        dato="archivo-del-reporte-de-arca"
        etiqueta="Reporte"
        nombre="archivo"
        aceptar=".csv,.xlsx"
        alElegir={alElegir}
      />,
    );
    await expect.element(page.getByText("Reporte")).toBeVisible();
    const campo = page.getByLabelText("Reporte");
    await expect.element(campo).toHaveAttribute("type", "file");
    await expect.element(campo).toHaveAttribute("accept", ".csv,.xlsx");
    await userEvent.upload(campo, new File(["a;b\r\n"], "reporte.csv", { type: "text/csv" }));
    expect(alElegir).toHaveBeenCalledTimes(1);
    expect(alElegir.mock.calls[0]?.[0]?.name).toBe("reporte.csv");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("el error y la ayuda se asocian por ARIA y el campo se marca inválido", async () => {
    await render(
      <CampoDeArchivo
        dato="archivo-del-reporte-de-arca"
        etiqueta="Reporte"
        nombre="archivo"
        ayuda="Excel o CSV."
        error="No se pudo leer el archivo"
      />,
    );
    const campo = page.getByLabelText("Reporte");
    await expect.element(campo).toHaveAttribute("aria-invalid", "true");
    await expect
      .element(campo)
      .toHaveAccessibleDescription("Excel o CSV. No se pudo leer el archivo");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("deshabilitado no se puede usar y lo obligatorio se marca con texto", async () => {
    await render(
      <CampoDeArchivo
        dato="archivo-del-reporte-de-arca"
        etiqueta="Reporte"
        nombre="archivo"
        deshabilitado
        obligatorio="obligatorio"
      />,
    );
    await expect.element(page.getByLabelText("Reporte (obligatorio)")).toBeDisabled();
  });
});
