import { textosDeCobrar } from "../cobrar/textos-de-cobrar";
import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { type Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { type CotizacionDeLaVenta } from "../venta/modelo-de-la-cuenta";
import { textosDeLaVenta, type ProductoDeLaVenta } from "../venta/modelo-de-venta-rapida";
import { CatalogoDeLaMesa } from "./CatalogoDeLaMesa.cliente";

/**
 * FAM-3: las familias en la MESA (reusa los componentes de la venta rápida). Un renglón que se despliega; al elegir un miembro lo que se agrega a la cuenta de la mesa es el producto completo
 * (su id y su nombre completo en la hoja); un doble toque en «Agregar» agrega una sola vez; mientras hay un pedido en vuelo (`ocupado`) los miembros no se pueden tocar.
 */
const base = {
  codigo: null,
  codigoDeBarras: null,
  seccionId: "bebidas",
  unidadDeVentaId: "UNIDAD",
  pasoMinimo: "1.0000",
  porcionesOfrecidas: [],
  variante: null,
  grupos: [],
  precio: { tipo: "BASE", importe: "1800.00" },
} as const;
const GASEOSAS = { id: "f-gaseosas", nombre: "Gaseosas", mayorPrecioPrimero: false } as const;
const productos: readonly ProductoDeLaVenta[] = [
  {
    ...base,
    id: "zero",
    nombre: "Coca-Cola Zero 500 cc",
    familia: GASEOSAS,
    nombreEnLaFamilia: "Zero",
    posicionEnLaFamilia: 1,
  },
  {
    ...base,
    id: "pomelo",
    nombre: "Aquarius Pomelo 500 cc",
    familia: GASEOSAS,
    nombreEnLaFamilia: null,
    posicionEnLaFamilia: 2,
  },
];
const secciones = [{ id: "bebidas", nombre: "Bebidas" }] as const;
const cotizar = () =>
  Promise.resolve<Respuesta<CotizacionDeLaVenta>>({
    ok: true,
    dato: {
      total: { moneda: "ARS", monto: "1800.00" },
      lineas: [
        {
          precioUnitario: { moneda: "ARS", monto: "1800.00" },
          importe: { moneda: "ARS", monto: "1800.00" },
        },
      ],
    },
  });

async function catalogo(ocupado = false) {
  const alAgregar = vi.fn();
  await render(
    <CatalogoDeLaMesa
      secciones={secciones}
      productos={productos}
      textos={textosDeLaVenta()}
      cotizar={cotizar}
      textosDeCero={textosDeCobrar()}
      ocupado={ocupado}
      alAgregar={alAgregar}
    />,
  );
  return alAgregar;
}
const renglon = () => page.getByRole("button", { name: "Gaseosas $ 1.800,00", exact: true });
const botonAgregar = () => page.getByRole("button", { name: /^Agregar( ·|$)/ });

describe("CatalogoDeLaMesa: las familias del POS (FAM-3)", () => {
  it("un renglón cerrado que, al abrirlo, muestra cada producto con su nombre en la familia (o el completo)", async () => {
    await catalogo();
    await expect.element(renglon()).toHaveAttribute("aria-expanded", "false");
    expect(page.getByRole("button", { name: /Zero/ }).elements()).toHaveLength(0);
    await userEvent.click(renglon());
    await expect.element(page.getByRole("button", { name: "Zero $ 1.800,00" })).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Aquarius Pomelo 500 cc $ 1.800,00" }))
      .toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("al elegir un miembro, la hoja lleva el nombre completo y a la cuenta de la mesa va el producto completo, una sola vez con doble toque", async () => {
    const alAgregar = await catalogo();
    await userEvent.click(renglon());
    await userEvent.click(page.getByRole("button", { name: "Zero $ 1.800,00" }));
    await expect.element(page.getByRole("dialog", { name: "Coca-Cola Zero 500 cc" })).toBeVisible();
    const agregar = botonAgregar();
    await expect.element(agregar).toBeEnabled();
    tocar(agregar);
    tocar(agregar);
    await new Promise((r) => setTimeout(r, 250));
    expect(alAgregar).toHaveBeenCalledTimes(1);
    expect(alAgregar.mock.calls[0]?.[0]).toMatchObject({ productoId: "zero" });
  });

  it("con un pedido en vuelo los miembros no se pueden tocar", async () => {
    await catalogo(true);
    await userEvent.click(renglon());
    await expect.element(page.getByRole("button", { name: "Zero $ 1.800,00" })).toBeDisabled();
  });
});
