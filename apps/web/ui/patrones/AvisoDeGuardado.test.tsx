import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../pruebas/ayudas";
import { AvisoDeGuardado } from "./AvisoDeGuardado.cliente";

/**
 * «Guardado» tras guardar una ficha (H17 de Usuario 0), en Chromium: se anuncia como estado (`role="status"`), no roba el foco, pasa axe y saca la marca `?guardado=1` de la dirección sin navegar, así que
 * recargar o volver ya no lo muestra de nuevo.
 */
afterEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("AvisoDeGuardado", () => {
  it("muestra «Guardado» como aviso de estado, sin mover el foco, y es accesible", async () => {
    window.history.replaceState(null, "", "/catalogo/productos/p1?guardado=1");
    const antes = document.activeElement;
    await render(<AvisoDeGuardado texto="Guardado" />);
    const aviso = page.getByRole("status");
    await expect.element(aviso).toHaveTextContent("Guardado");
    await expect.element(aviso).toBeVisible();
    expect(document.activeElement).toBe(antes);
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
  });

  it("saca la marca de la dirección sin tocar el resto del camino ni los demás parámetros", async () => {
    window.history.replaceState(null, "", "/catalogo/productos/p1/precios?x=2&guardado=1#fin");
    await render(<AvisoDeGuardado texto="Guardado" />);
    await expect.poll(() => window.location.search).toBe("?x=2");
    expect(window.location.pathname).toBe("/catalogo/productos/p1/precios");
    expect(window.location.hash).toBe("#fin");
  });

  it("sin la marca en la dirección no la toca", async () => {
    window.history.replaceState(null, "", "/catalogo/productos/p1?otro=1");
    await render(<AvisoDeGuardado texto="Guardado" />);
    expect(window.location.search).toBe("?otro=1");
  });
});
