import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { SaleEnLaCartaDeLaPromocion } from "./SaleEnLaCartaDeLaPromocion.cliente";
import { textosDeSaleEnLaCarta } from "./textos-de-sale-en-la-carta";

/**
 * «Sale en la carta» en Chromium (E8-T10, PR-E3): la casilla manda el ESTADO que se quiere (no alterna); prender pide primero la sección y manda al elegirla; apagar manda la sección de siempre;
 * cambiar la sección con la promoción prendida la mueve; si el servidor rechaza, vuelve a lo que estaba y dice el error; un doble toque no manda dos cambios distintos; axe.
 * La pantalla no decide nada: permiso, local, perilla y sección los decide el servidor.
 */
const ID = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const BEBIDAS = "1c0a7b2f-3d4e-4f60-9b8c-0d1e2f3a4b5c";
const PLATOS = "2d1b8c3a-4e5f-4071-8c9d-1e2f3a4b5c6d";
const SECCIONES = [
  { id: BEBIDAS, nombre: "Bebidas" },
  { id: PLATOS, nombre: "Platos" },
] as const;
const textos = textosDeSaleEnLaCarta();
const casilla = () => page.getByRole("checkbox", { name: "Sale en la carta", exact: true });
const seccion = (nombre: string) => page.getByRole("radio", { name: nombre, exact: true });

type Cambiar = (pedido: unknown) => Promise<{ error: ReturnType<typeof errorDeCodigo> | null }>;
const pantalla = async (
  inicial: { sale: boolean; seccionId: string | null },
  cambiar: Cambiar = () => Promise.resolve({ error: null }),
) => {
  const espia = vi.fn(cambiar);
  await render(
    <SaleEnLaCartaDeLaPromocion
      promocionId={ID}
      secciones={SECCIONES}
      inicial={inicial}
      textos={{ saleEnLaCarta: textos.saleEnLaCarta, seccionDeLaCarta: textos.seccionDeLaCarta }}
      cambiar={espia}
    />,
  );
  return espia;
};

describe("«Sale en la carta» de una promoción", () => {
  it("apagada: solo la casilla, sin elegir sección", async () => {
    await pantalla({ sale: false, seccionId: null });
    await expect.element(casilla()).not.toBeChecked();
    expect(page.getByRole("radio").elements()).toHaveLength(0);
  });

  it("prender pide primero la sección y manda el estado al elegirla", async () => {
    const cambiar = await pantalla({ sale: false, seccionId: null });
    await userEvent.click(casilla());
    expect(cambiar).not.toHaveBeenCalled();
    await expect.element(page.getByText("Sección de la carta")).toBeVisible();
    await userEvent.click(seccion("Platos"));
    await expect.poll(() => cambiar.mock.calls.length).toBe(1);
    expect(cambiar).toHaveBeenCalledWith({ promocionId: ID, sale: true, seccionId: PLATOS });
  });

  it("prendida: muestra su sección; cambiarla la mueve; apagar manda la sección de siempre", async () => {
    const cambiar = await pantalla({ sale: true, seccionId: BEBIDAS });
    await expect.element(casilla()).toBeChecked();
    await expect.element(seccion("Bebidas")).toBeChecked();
    await userEvent.click(seccion("Platos"));
    await expect.poll(() => cambiar.mock.calls.length).toBe(1);
    expect(cambiar).toHaveBeenLastCalledWith({ promocionId: ID, sale: true, seccionId: PLATOS });
    await userEvent.click(casilla());
    await expect.poll(() => cambiar.mock.calls.length).toBe(2);
    expect(cambiar).toHaveBeenLastCalledWith({ promocionId: ID, sale: false, seccionId: PLATOS });
    expect(page.getByRole("radio").elements()).toHaveLength(0);
  });

  it("si el servidor rechaza, vuelve a lo que estaba y dice el motivo", async () => {
    await pantalla({ sale: true, seccionId: BEBIDAS }, () =>
      Promise.resolve({ error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") }),
    );
    await userEvent.click(casilla());
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await expect.element(casilla()).toBeChecked();
    await expect.element(seccion("Bebidas")).toBeChecked();
  });

  it("DOBLE TOQUE: el segundo toque no manda otro cambio distinto mientras el primero está en vuelo", async () => {
    let soltar: () => void = () => undefined;
    const cambiar = await pantalla(
      { sale: true, seccionId: BEBIDAS },
      () =>
        new Promise((resolver) => {
          soltar = () => {
            resolver({ error: null });
          };
        }),
    );
    await userEvent.click(casilla());
    // Mientras el pedido está en vuelo la casilla queda apagada: el segundo toque no puede mandar nada.
    await expect.element(casilla()).toBeDisabled();
    expect(cambiar).toHaveBeenCalledTimes(1);
    soltar();
    await expect.element(casilla()).not.toBeChecked();
  });

  it.each([
    [390, 844],
    [1280, 800],
  ])("sin violaciones de accesibilidad a %i px", async (ancho, alto) => {
    await page.viewport(ancho, alto);
    await pantalla({ sale: true, seccionId: BEBIDAS });
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});
