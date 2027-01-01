import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { violacionesDeAccesibilidad, tocar } from "../../pruebas/ayudas";
import { ESPERA_ANTES_DE_CONFIRMAR_MS } from "../../patrones/useEsperaTrasElAviso";
import { armarLasFunciones } from "./modelo-de-configuracion";
import { PantallaDeConfiguracion } from "./PantallaDeConfiguracion";
import { frenarElReloj, hasta, pasar } from "../../pruebas/reloj-falso";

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
    const apagar = page.getByRole("button", { name: "Apagar" });
    frenarElReloj();
    await pantalla.rerender(
      <PantallaDeConfiguracion funciones={conAccion(true, true, accion, 3)} />,
    );
    tocar(apagar);
    tocar(apagar);
    await hasta();
    expect(accion).not.toHaveBeenCalled();
    await pasar(ESPERA_ANTES_DE_CONFIRMAR_MS - 1);
    tocar(apagar);
    await hasta();
    expect(accion).not.toHaveBeenCalled();
    await pasar(1);
    vi.useRealTimers();
    await userEvent.click(apagar);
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

  it.each([
    [390, ""],
    [360, ""],
    [360, ":root { font-size: 28px !important; }"],
  ])(
    "«Facturar antes de cobrar» entra en %i px sin correr la página y pasa axe %s",
    async (ancho, css) => {
      const hoja = new CSSStyleSheet();
      hoja.replaceSync(css);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, hoja];
      try {
        await page.viewport(ancho - 32, 844);
        const accion = vi.fn().mockResolvedValue({ error: null });
        await render(
          <PantallaDeConfiguracion
            funciones={armarLasFunciones([
              { clave: "facturar_antes_de_cobrar", incluida: true, encendida: true, numero: 0 },
            ]).map((f) => ({ ...f, accion }))}
          />,
        );
        await expect
          .element(page.getByRole("heading", { name: "Facturar antes de cobrar" }))
          .toBeVisible();
        await expect.element(page.getByText("Encendido")).toBeVisible();
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
          document.documentElement.clientWidth,
        );
        expect(await violacionesDeAccesibilidad()).toEqual([]);
      } finally {
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter((h) => h !== hoja);
        await page.viewport(390, 844);
      }
    },
  );
});
