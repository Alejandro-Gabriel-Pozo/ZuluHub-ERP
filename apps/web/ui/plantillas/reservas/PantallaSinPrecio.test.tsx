import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import "../../tokens.css";
import { armarLasSinPrecio } from "./modelo-sin-precio";
import { PantallaSinPrecio } from "./PantallaSinPrecio";

/** «Sin precio» en Chromium real: una fila por habitación con el paso a su reserva; sin filas, «Sin resultados»; a 390 px no se sale de la pantalla; pasa axe. */
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

describe("«Sin precio»", () => {
  it("dibuja cada habitación con su enlace a la reserva; a 360, 390 y 768 px, con letra ancha y un titular largo sin espacios, ni se corre de costado ni parte fechas o el botón", async () => {
    const antes = document.body.style.fontFamily;
    document.body.style.fontFamily = "'DejaVu Sans', Verdana, sans-serif";
    try {
      for (const ancho of [360, 390, 768, 1280]) {
        await page.viewport(ancho, 844);
        const { unmount } = await render(
          <PantallaSinPrecio
            sinPrecio={armarLasSinPrecio({
              filas: [
                {
                  estadiaId: "e1",
                  reservaId: "r1",
                  habitacion: "101",
                  titular: "reservas.fernandezetcheverrymariadelosangeles@ejemplo.com.ar",
                  entrada: "2026-12-12",
                  salida: "2026-12-15",
                },
              ],
            })}
          />,
        );
        const enlace = page.getByRole("link", { name: "Ver reserva" }).element();
        expect(enlace.getAttribute("href")).toBe("/reservas/reserva?id=r1");
        await expect.element(page.getByRole("row", { name: /101/ })).toBeVisible();
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
        // Un solo renglón: el alto del texto de la fecha no pasa de dos líneas (rótulo y fecha) y el botón no crece.
        const fecha = page.getByRole("cell", { name: "12/12/2026" }).element();
        const linea = Number.parseFloat(getComputedStyle(fecha).lineHeight);
        expect(fecha.getBoundingClientRect().height).toBeLessThan(linea * 3);
        expect(enlace.getBoundingClientRect().height).toBeLessThan(linea * 3);
        expect(await violacionesDeAccesibilidad()).toEqual([]);
        await unmount();
      }
    } finally {
      document.body.style.fontFamily = antes;
      await page.viewport(390, 844);
    }
  });

  it("sin filas dice «Sin resultados» y no dibuja la tabla", async () => {
    await render(<PantallaSinPrecio sinPrecio={armarLasSinPrecio({ filas: [] })} />);
    await expect.element(page.getByText("Sin resultados")).toBeVisible();
    expect(document.querySelector("table")).toBeNull();
  });
});
