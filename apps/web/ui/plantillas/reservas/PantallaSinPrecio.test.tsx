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
  it("dibuja cada habitación con su enlace a la reserva y a 390 px no se corre de costado", async () => {
    await page.viewport(390, 844);
    await render(
      <PantallaSinPrecio
        sinPrecio={armarLasSinPrecio({
          filas: [
            {
              estadiaId: "e1",
              reservaId: "r1",
              habitacion: "101",
              titular: "Pérez, Ana María de los Ángeles",
              entrada: "2026-12-12",
              salida: "2026-12-15",
            },
          ],
        })}
      />,
    );
    await expect.element(page.getByRole("row", { name: /101 Pérez/ })).toBeVisible();
    const enlace = page.getByRole("link", { name: "Ver reserva" }).element();
    expect(enlace.getAttribute("href")).toBe("/reservas/reserva?id=r1");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin filas dice «Sin resultados» y no dibuja la tabla", async () => {
    await render(<PantallaSinPrecio sinPrecio={armarLasSinPrecio({ filas: [] })} />);
    await expect.element(page.getByText("Sin resultados")).toBeVisible();
    expect(document.querySelector("table")).toBeNull();
  });
});
