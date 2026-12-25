import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../pruebas/ayudas";
import { VolverConPalabra } from "./VolverConPalabra";

/** «‹ Volver» en Chromium: enlace o botón, con la palabra a la vista, del alto táctil, sin estirarse en una columna y con la letra del navegador agrandada. */
const caja = (el: Element) => el.getBoundingClientRect();

afterEach(async () => {
  document.documentElement.style.removeProperty("font-size");
  await page.viewport(390, 844);
});

describe("VolverConPalabra", () => {
  it.each([360, 390, 1280])(
    "a %i px: enlace y botón miden 48 de alto y no se estiran",
    async (ancho) => {
      await page.viewport(ancho, 800);
      await render(
        <div style={{ display: "flex", flexDirection: "column" }}>
          <VolverConPalabra href="/a-la-lista" etiqueta="Volver a la lista" />
          <VolverConPalabra alTocar={() => {}} />
        </div>,
      );
      const enlace = page.getByRole("link", { name: "Volver a la lista" }).element();
      const boton = page.getByRole("button", { name: "Volver" }).element();
      for (const el of [enlace, boton]) {
        expect(el.textContent).toBe("Volver");
        expect(caja(el).height).toBe(48);
        expect(caja(el).width).toBeLessThan(130);
        expect(el.hasAttribute("data-volver")).toBe(false);
      }
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    },
  );

  it("con la letra en 24 px crece el alto y la palabra no se parte", async () => {
    document.documentElement.style.setProperty("font-size", "24px");
    await render(<VolverConPalabra alTocar={() => {}} />);
    const boton = page.getByRole("button", { name: "Volver" }).element();
    expect(caja(boton).height).toBe(72);
    expect(boton.scrollWidth).toBeLessThanOrEqual(boton.clientWidth);
  });

  it("como botón: el teclado lo activa y apagado no hace nada", async () => {
    const alTocar = vi.fn();
    const vista = await render(<VolverConPalabra alTocar={alTocar} />);
    page.getByRole("button", { name: "Volver" }).element().focus();
    await userEvent.keyboard("{Enter}");
    expect(alTocar).toHaveBeenCalledTimes(1);
    await vista.rerender(<VolverConPalabra alTocar={alTocar} deshabilitado />);
    await expect.element(page.getByRole("button", { name: "Volver" })).toBeDisabled();
  });
});
