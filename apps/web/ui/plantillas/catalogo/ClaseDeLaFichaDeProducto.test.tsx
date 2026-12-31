import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { legibleYTocable } from "../../pruebas/ayudas-de-emision";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { ClaseDeLaFichaDeProducto } from "./ClaseDeLaFichaDeProducto.cliente";
import { armarLaClaseDelProducto } from "./modelo-de-clase-de-producto";

/**
 * «Cambiar clase» de la ficha de un producto en Chromium: el botón, el doble toque, el botón apagado sin permiso, el rechazo del servidor debajo (el genérico aprobado), el teclado y axe en 390 y
 * 1280 px.
 */
const ok: AccionDeFormulario = () => Promise.resolve({ error: null });

const tarjeta = (puede = true, accion: AccionDeFormulario = ok) => {
  const clase = armarLaClaseDelProducto("REVENTA", puede);
  if (clase === null) throw new Error("la clase de la prueba tiene que poder cambiarse");
  return <ClaseDeLaFichaDeProducto clase={clase} accion={accion} />;
};
const boton = () => page.getByRole("button", { name: "Cambiar clase", exact: true });

afterEach(async () => {
  await page.viewport(390, 844);
});

describe("ClaseDeLaFichaDeProducto", () => {
  it("axe, tamaños y sin desborde en 390 y 1280 px", async () => {
    for (const [ancho, alto] of [
      [390, 900],
      [1280, 700],
    ] as const) {
      await page.viewport(ancho, alto);
      const { unmount } = await render(tarjeta());
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      legibleYTocable();
      await unmount();
    }
  });

  it("dos toques seguidos no vuelven atrás: con la clase ya cambiada, el toque de más no cuenta; pasado medio segundo, sí", async () => {
    const volver = vi.fn(ok);
    const otra = armarLaClaseDelProducto("VENDIBLE", true);
    if (otra === null) throw new Error("la clase de la prueba tiene que poder cambiarse");
    const { rerender } = await render(tarjeta());
    await rerender(<ClaseDeLaFichaDeProducto clase={otra} accion={volver} />);
    tocar(boton());
    tocar(boton());
    expect(volver).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 600));
    tocar(boton());
    await vi.waitFor(() => expect(volver).toHaveBeenCalledTimes(1));
  });

  it("muestra «Cambiar clase» y manda su acción", async () => {
    const accion = vi.fn(ok);
    await render(tarjeta(true, accion));
    await expect.element(boton()).toBeVisible();
    tocar(boton());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
  });

  it("el segundo toque no manda un segundo envío", async () => {
    let liberar: () => void = () => undefined;
    const accion = vi.fn(async () => {
      await new Promise<void>((r) => {
        liberar = r;
      });
      return { error: null };
    });
    await render(tarjeta(true, accion));
    tocar(boton());
    await expect.element(boton()).toHaveAttribute("aria-busy", "true");
    tocar(boton());
    tocar(boton());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    liberar();
    await expect.element(boton()).not.toHaveAttribute("aria-busy", "true");
    expect(accion).toHaveBeenCalledTimes(1);
  });

  it("sin permiso el botón sale apagado y no manda nada", async () => {
    const accion = vi.fn(ok);
    await render(tarjeta(false, accion));
    await expect.element(boton()).toBeDisabled();
    expect(accion).not.toHaveBeenCalled();
  });

  it("el rechazo del servidor sale debajo del botón, con el genérico aprobado", async () => {
    const rechazo: AccionDeFormulario = () =>
      Promise.resolve({ error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") });
    await render(tarjeta(true, rechazo));
    tocar(boton());
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("el teclado llega al botón", async () => {
    await render(tarjeta());
    await userEvent.tab();
    expect(document.activeElement?.textContent).toBe("Cambiar clase");
  });
});
