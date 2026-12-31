import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { ESPERA_ANTES_DE_CONFIRMAR_MS } from "../../patrones/useEsperaTrasElAviso";
import { armarLasFunciones } from "./modelo-de-configuracion";
import { PantallaDeConfiguracion } from "./PantallaDeConfiguracion";

/** «Configuración» en Chromium real: cómo está la función y el botón para cambiarla; lo que el plan no incluye queda apagado; pasa axe. */
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const conAccion = (incluida: boolean, encendida: boolean, accion = vi.fn(), numero = 2) =>
  armarLasFunciones([{ clave: "cobro_de_senas", incluida, encendida, numero }]).map((f) => ({
    ...f,
    accion: accion.mockResolvedValue({ error: null }),
  }));

describe("«Configuración»", () => {
  it("apagada dice «Apagado», «Encender» envía una vez; axe", async () => {
    const accion = vi.fn();
    await render(<PantallaDeConfiguracion funciones={conAccion(true, false, accion)} />);
    await expect.element(page.getByRole("heading", { name: "Cobro de señas" })).toBeVisible();
    await expect.element(page.getByText("Apagado")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await page.getByRole("button", { name: "Encender" }).click();
    await vi.waitFor(() => expect(accion).toHaveBeenCalledOnce());
  });

  it("sin el plan se la ve apagada, no se puede encender y lo dice; axe", async () => {
    await render(<PantallaDeConfiguracion funciones={conAccion(false, true)} />);
    await expect.element(page.getByText("Apagado")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Encender" })).toBeDisabled();
    await expect
      .element(page.getByText("Esta función no está incluida en el plan de la empresa."))
      .toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("después de un cambio, el toque siguiente no cuenta hasta que pasa la espera", async () => {
    const accion = vi.fn();
    const pantalla = await render(
      <PantallaDeConfiguracion funciones={conAccion(true, false, accion)} />,
    );
    await pantalla.rerender(
      <PantallaDeConfiguracion funciones={conAccion(true, true, accion, 3)} />,
    );
    await page.getByRole("button", { name: "Apagar" }).click();
    await page.getByRole("button", { name: "Apagar" }).click();
    expect(accion).not.toHaveBeenCalled();
    await new Promise((listo) => setTimeout(listo, ESPERA_ANTES_DE_CONFIRMAR_MS + 100));
    await page.getByRole("button", { name: "Apagar" }).click();
    await vi.waitFor(() => expect(accion).toHaveBeenCalledOnce());
  });

  it("«Los datos cambiaron…» queda a la vista cuando la pantalla se rearma con el número nuevo", async () => {
    const error = errorDeCodigo("FISCAL_VERSION_DESACTUALIZADA");
    const accion = vi.fn();
    const conError = (numero: number) =>
      conAccion(true, false, accion, numero).map((f) => ({
        ...f,
        accion: () => Promise.resolve({ error }),
      }));
    const pantalla = await render(<PantallaDeConfiguracion funciones={conError(2)} />);
    await page.getByRole("button", { name: "Encender" }).click();
    await expect.element(page.getByText(/Los datos cambiaron/)).toBeVisible();
    await pantalla.rerender(<PantallaDeConfiguracion funciones={conError(4)} />);
    await expect.element(page.getByText(/Los datos cambiaron/)).toBeVisible();
  });
});
