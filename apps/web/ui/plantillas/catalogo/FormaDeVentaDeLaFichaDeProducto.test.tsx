import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { legibleYTocable } from "../../pruebas/ayudas-de-emision";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { FormaDeVentaDeLaFichaDeProducto } from "./FormaDeVentaDeLaFichaDeProducto.cliente";
import { armarLaFormaDeVenta, rotuloDelPaso } from "./modelo-de-forma-de-venta";

/**
 * «Cómo se vende» de la ficha de un producto en Chromium: las tres porciones, lo que viaja en el formulario (solo las marcadas), el doble toque, el botón apagado sin permiso, el rechazo del servidor
 * debajo (el genérico aprobado), el teclado y axe en 390 y 1280 px.
 */
const ok: AccionDeFormulario = () => Promise.resolve({ error: null });

const tarjeta = (porciones: readonly number[] = [2], puede = true, accion = ok) => (
  <FormaDeVentaDeLaFichaDeProducto
    forma={armarLaFormaDeVenta([2, 4, 8], porciones, puede)}
    paso={rotuloDelPaso(porciones)}
    accion={accion}
  />
);
const guardar = () => page.getByRole("button", { name: "Guardar", exact: true });
const casilla = (rotulo: string) => page.getByRole("checkbox", { name: rotulo, exact: true });

afterEach(async () => {
  await page.viewport(390, 844);
});

describe("FormaDeVentaDeLaFichaDeProducto", () => {
  it("axe, tamaños y sin desborde en 390 y 1280 px", async () => {
    for (const [ancho, alto] of [
      [390, 900],
      [1280, 700],
    ] as const) {
      await page.viewport(ancho, alto);
      const { unmount } = await render(tarjeta([2, 8]));
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      legibleYTocable();
      await unmount();
    }
  });

  it("muestra el título, las tres porciones con las ya ofrecidas marcadas y el paso mínimo", async () => {
    await render(tarjeta([2, 8]));
    await expect.element(page.getByText("Cómo se vende")).toBeVisible();
    await expect.element(casilla("½")).toBeChecked();
    await expect.element(casilla("¼")).not.toBeChecked();
    await expect.element(casilla("⅛")).toBeChecked();
    await expect.element(page.getByText("Paso mínimo: ⅛")).toBeVisible();
  });

  it("por unidad (ninguna marcada) no muestra el paso mínimo", async () => {
    await render(tarjeta([]));
    await expect.element(casilla("½")).not.toBeChecked();
    expect(page.getByText("Paso mínimo").elements()).toHaveLength(0);
  });

  it("manda solo las porciones marcadas y ningún otro dato", async () => {
    let recibido: FormData | null = null;
    const accion: AccionDeFormulario = (_previo, datos) => {
      recibido = datos;
      return Promise.resolve({ error: null });
    };
    await render(tarjeta([2], true, accion));
    await casilla("⅛").click();
    await casilla("½").click();
    tocar(guardar());
    await vi.waitFor(() => expect(recibido).not.toBeNull());
    const datos = recibido as unknown as FormData;
    expect(datos.getAll("porciones")).toEqual(["8"]);
    expect([...datos.keys()].every((k) => k === "porciones" || k.startsWith("$ACTION"))).toBe(true);
  });

  it("el segundo toque no manda un segundo envío", async () => {
    let liberar: () => void = () => undefined;
    const accion = vi.fn(async () => {
      await new Promise<void>((r) => {
        liberar = r;
      });
      return { error: null };
    });
    await render(tarjeta([2], true, accion));
    tocar(guardar());
    await expect.element(guardar()).toHaveAttribute("aria-busy", "true");
    tocar(guardar());
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    liberar();
    await expect.element(guardar()).not.toHaveAttribute("aria-busy", "true");
    expect(accion).toHaveBeenCalledTimes(1);
  });

  it("sin permiso el botón sale apagado y no manda nada", async () => {
    const accion = vi.fn(ok);
    await render(tarjeta([2], false, accion));
    await expect.element(guardar()).toBeDisabled();
    expect(accion).not.toHaveBeenCalled();
  });

  it("el rechazo del servidor sale debajo del botón, con el genérico aprobado", async () => {
    const rechazo: AccionDeFormulario = () =>
      Promise.resolve({ error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") });
    await render(tarjeta([2], true, rechazo));
    tocar(guardar());
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("el teclado recorre las tres casillas y llega al botón", async () => {
    await render(tarjeta([2]));
    await userEvent.tab();
    expect(document.activeElement?.getAttribute("type")).toBe("checkbox");
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();
    expect(document.activeElement?.textContent).toBe("Guardar");
  });
});
