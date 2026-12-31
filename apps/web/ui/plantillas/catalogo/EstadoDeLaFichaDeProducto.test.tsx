import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { legibleYTocable } from "../../pruebas/ayudas-de-emision";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { EstadoDeLaFichaDeProducto } from "./EstadoDeLaFichaDeProducto.cliente";
import { armarElEstadoDelProducto } from "./modelo-de-estado-de-producto";

/**
 * El estado de la ficha de un producto en Chromium (maqueta `productos.html`, botón «Desactivar» / «Reactivar» y marca «Desactivado»): la marca y el botón de cada estado, el doble toque, el botón
 * apagado sin permiso, el motivo del servidor debajo, el teclado y axe en 390 y 1280 px.
 */
const ok: AccionDeFormulario = () => Promise.resolve({ error: null });

const tarjeta = (activo: boolean, puede = true, accion: AccionDeFormulario = ok) => (
  <EstadoDeLaFichaDeProducto estado={armarElEstadoDelProducto(activo, puede)} accion={accion} />
);
const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });

afterEach(async () => {
  await page.viewport(390, 844);
});

describe("EstadoDeLaFichaDeProducto", () => {
  it("axe, tamaños y sin desborde en 390 y 1280 px", async () => {
    for (const [ancho, alto] of [
      [390, 900],
      [1280, 700],
    ] as const) {
      await page.viewport(ancho, alto);
      const { unmount } = await render(tarjeta(false));
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      legibleYTocable();
      await unmount();
    }
  });

  it("activo: «Desactivar» y sin marca", async () => {
    await render(tarjeta(true));
    await expect.element(boton("Desactivar")).toBeVisible();
    expect(document.body.textContent).not.toContain("Desactivado");
  });

  it("desactivado: la marca «Desactivado» y «Reactivar»", async () => {
    await render(tarjeta(false));
    await expect.element(page.getByText("Desactivado", { exact: true })).toBeVisible();
    await expect.element(boton("Reactivar")).toBeVisible();
  });

  it("el botón manda su acción", async () => {
    const accion = vi.fn(ok);
    await render(tarjeta(true, true, accion));
    tocar(boton("Desactivar"));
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
    await render(tarjeta(true, true, accion));
    tocar(boton("Desactivar"));
    await expect.element(boton("Desactivar")).toHaveAttribute("aria-busy", "true");
    tocar(boton("Desactivar"));
    tocar(boton("Desactivar"));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    liberar();
    await expect.element(boton("Desactivar")).not.toHaveAttribute("aria-busy", "true");
    expect(accion).toHaveBeenCalledTimes(1);
  });

  it("triple toque: cuando aparece el botón contrario, el toque de más no lo deshace; pasado medio segundo, sí", async () => {
    const reactivar = vi.fn(ok);
    const { rerender } = await render(tarjeta(true));
    await rerender(tarjeta(false, true, reactivar));
    tocar(boton("Reactivar"));
    tocar(boton("Reactivar"));
    expect(reactivar).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 600));
    tocar(boton("Reactivar"));
    await vi.waitFor(() => expect(reactivar).toHaveBeenCalledTimes(1));
  });

  it("sin permiso el botón sale apagado y no manda nada", async () => {
    const accion = vi.fn(ok);
    await render(tarjeta(true, false, accion));
    await expect.element(boton("Desactivar")).toBeDisabled();
    expect(accion).not.toHaveBeenCalled();
  });

  it("el motivo del servidor sale debajo del botón, con el texto aprobado", async () => {
    const rechazo: AccionDeFormulario = () =>
      Promise.resolve({ error: errorDeCodigo("CATALOGO_PRODUCTO_CON_EXISTENCIA") });
    await render(tarjeta(true, true, rechazo));
    tocar(boton("Desactivar"));
    await expect.element(page.getByText("Primero dejá la existencia en 0.")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("el teclado llega al botón", async () => {
    await render(tarjeta(true));
    await userEvent.tab();
    expect(document.activeElement?.textContent).toBe("Desactivar");
  });
});
