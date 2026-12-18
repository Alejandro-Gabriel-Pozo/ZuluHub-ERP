import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { HojaDePromocion } from "./HojaDePromocion.cliente";
import { SeccionDePromociones } from "./SeccionDePromociones.cliente";
import type { PromocionParaLaVenta } from "./modelo-de-venta-de-promocion";
import { textosDeLaVenta } from "./modelo-de-venta-rapida";
import { textosDeVentaDePromocion } from "./textos-de-venta-de-promocion";

/**
 * La venta de una promoción en Chromium (E8-T10, PR-E1b), la misma hoja para el salón y el mostrador: «Agregar» apagado hasta decidir todo lo obligatorio, una elección por unidad de un lugar a
 * elegir, la medida y las opciones del plato elegido, lo que se manda al servidor (sin precio ni cantidad), un segundo toque que no repite, la sección que dibuja cada promoción una vez y axe.
 */
const PROMO: PromocionParaLaVenta = {
  id: "promo-1",
  nombre: "Menú ejecutivo",
  precio: "5000.000000",
  lugares: [
    {
      cantidad: 1,
      fijo: true,
      elegibles: [{ productoId: "hamburguesa", nombre: "Hamburguesa", medidas: [], grupos: [] }],
    },
    {
      cantidad: 2,
      fijo: false,
      elegibles: [
        {
          productoId: "cafe",
          nombre: "Café",
          medidas: [
            { id: "m-chico", nombre: "Chico" },
            { id: "m-grande", nombre: "Grande" },
          ],
          grupos: [],
        },
        {
          productoId: "jugo",
          nombre: "Jugo",
          medidas: [],
          grupos: [
            {
              id: "g-sabor",
              nombre: "Sabor",
              obligatorio: true,
              admiteVarias: false,
              opciones: [
                { id: "o-naranja", nombre: "Naranja" },
                { id: "o-pomelo", nombre: "Pomelo" },
              ],
            },
          ],
        },
        { productoId: "soda", nombre: "Soda", medidas: [], grupos: [] },
      ],
    },
  ],
};

afterEach(() => {
  vi.restoreAllMocks();
});

const hoja = (alAgregar = vi.fn(), alCancelar = vi.fn()) => (
  <HojaDePromocion
    promocion={PROMO}
    textos={textosDeLaVenta()}
    textosDePromocion={textosDeVentaDePromocion()}
    alAgregar={alAgregar}
    alCancelar={alCancelar}
  />
);
const agregar = () => page.getByRole("button", { name: /^Agregar/ });
const radio = (nombre: string, indice = 0) =>
  page.getByRole("radio", { name: nombre, exact: true }).nth(indice);

describe("la hoja de una promoción", () => {
  it("muestra el precio del combo, el plato fijo como incluido y «Agregar» apagado hasta decidir todo", async () => {
    await render(hoja());
    await expect.element(page.getByText(/Hamburguesa/)).toBeVisible();
    await expect.element(agregar()).toBeDisabled();
    await expect.element(agregar()).toHaveTextContent("Agregar · $ 5.000,00");
  });

  it("pide una elección por unidad, con su medida y su opción obligatoria, y manda lo elegido sin precio ni cantidad", async () => {
    const alAgregar = vi.fn();
    await render(hoja(alAgregar));
    await userEvent.click(radio("Café", 0));
    await expect.element(agregar()).toBeDisabled();
    await userEvent.click(page.getByRole("radio", { name: "Grande", exact: true }));
    await userEvent.click(radio("Jugo", 1));
    await expect.element(agregar()).toBeDisabled();
    await userEvent.click(page.getByRole("radio", { name: "Pomelo", exact: true }));
    await expect.element(agregar()).toBeEnabled();
    await userEvent.click(agregar());
    expect(alAgregar).toHaveBeenCalledTimes(1);
    expect(alAgregar).toHaveBeenCalledWith({
      promocionId: "promo-1",
      elecciones: [
        { posicion: 1, unidad: 1, opcionIds: [] },
        { posicion: 2, unidad: 1, productoId: "cafe", varianteOpcionId: "m-grande", opcionIds: [] },
        { posicion: 2, unidad: 2, productoId: "jugo", opcionIds: ["o-pomelo"] },
      ],
    });
  });

  it("un segundo toque sobre «Agregar» no repite el envío", async () => {
    const alAgregar = vi.fn();
    await render(hoja(alAgregar));
    await userEvent.click(radio("Soda", 0));
    await userEvent.click(radio("Soda", 1));
    await userEvent.dblClick(agregar());
    expect(alAgregar).toHaveBeenCalledTimes(1);
  });

  it("cambiar de plato descarta la medida y las opciones del anterior", async () => {
    await render(hoja());
    await userEvent.click(radio("Café", 0));
    await userEvent.click(page.getByRole("radio", { name: "Chico", exact: true }));
    await userEvent.click(radio("Soda", 0));
    await expect
      .element(page.getByRole("radio", { name: "Chico", exact: true }))
      .not.toBeInTheDocument();
  });

  it("«Cancelar» cierra sin agregar", async () => {
    const alAgregar = vi.fn();
    const alCancelar = vi.fn();
    await render(hoja(alAgregar, alCancelar));
    await userEvent.click(page.getByRole("button", { name: "Cancelar" }));
    expect(alCancelar).toHaveBeenCalledTimes(1);
    expect(alAgregar).not.toHaveBeenCalled();
  });

  it.each([
    [390, 844],
    [1280, 800],
  ])("sin violaciones de accesibilidad a %i px", async (ancho, alto) => {
    await page.viewport(ancho, alto);
    await render(hoja());
    await userEvent.click(radio("Jugo", 0));
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});

describe("la sección «Promociones»", () => {
  it("dibuja cada promoción una sola vez con su nombre y su precio, y avisa cuál se tocó", async () => {
    const alAbrir = vi.fn();
    await render(
      <SeccionDePromociones
        promociones={[PROMO]}
        titulo="Promociones"
        ocupado={false}
        alAbrir={alAbrir}
      />,
    );
    await expect.element(page.getByRole("heading", { name: "Promociones" })).toBeVisible();
    expect(page.getByRole("button", { name: /Menú ejecutivo/ }).elements()).toHaveLength(1);
    await userEvent.click(page.getByRole("button", { name: /Menú ejecutivo/ }));
    expect(alAbrir).toHaveBeenCalledWith(PROMO);
  });

  it("con un pedido en vuelo no se abre otra hoja; sin promociones no se dibuja nada", async () => {
    const alAbrir = vi.fn();
    const { container, rerender } = await render(
      <SeccionDePromociones promociones={[PROMO]} titulo="Promociones" ocupado alAbrir={alAbrir} />,
    );
    await expect.element(page.getByRole("button", { name: /Menú ejecutivo/ })).toBeDisabled();
    await rerender(
      <SeccionDePromociones
        promociones={[]}
        titulo="Promociones"
        ocupado={false}
        alAbrir={alAbrir}
      />,
    );
    expect(container.textContent).toBe("");
  });
});
