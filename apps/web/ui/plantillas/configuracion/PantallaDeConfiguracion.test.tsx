import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { armarLasFunciones } from "./modelo-de-configuracion";
import { PantallaDeConfiguracion } from "./PantallaDeConfiguracion";

/** «Configuración» en Chromium real: cómo está la función y el botón para cambiarla; lo que el plan no incluye queda apagado; pasa axe. */
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const conAccion = (incluida: boolean, encendida: boolean, accion = vi.fn()) =>
  armarLasFunciones([{ clave: "cobro_de_senas", incluida, encendida, numero: 2 }]).map((f) => ({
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

  it("encendida ofrece «Apagar», también si el plan ya no la incluye", async () => {
    await render(<PantallaDeConfiguracion funciones={conAccion(false, true)} />);
    await expect.element(page.getByText("Encendido")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Apagar" })).toBeEnabled();
    await expect
      .element(page.getByText("Esta función no está incluida en el plan de la empresa."))
      .toBeVisible();
  });

  it("sin el plan no se puede encender y lo dice; axe", async () => {
    await render(<PantallaDeConfiguracion funciones={conAccion(false, false)} />);
    await expect.element(page.getByRole("button", { name: "Encender" })).toBeDisabled();
    await expect
      .element(page.getByText("Esta función no está incluida en el plan de la empresa."))
      .toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});
