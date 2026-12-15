import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { type Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { PantallaDeVentaRapida } from "./PantallaDeVentaRapida.cliente";
import { textosDeLaVenta, type ProductoDeLaVenta } from "./modelo-de-venta-rapida";
import { type CotizacionDeLaVenta } from "./modelo-de-la-cuenta";

/**
 * FAM-3: las familias en la venta rápida. UN renglón que se despliega con el nombre de la familia; al abrirlo, cada producto con su nombre en la familia (o el completo); al elegirlo, la hoja y la
 * cuenta llevan el NOMBRE COMPLETO; el despliegue no cambia el precio; un doble toque agrega una sola unidad; con algo escrito en el buscador no se agrupa y se encuentra por nombre completo y corto.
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
    id: "agua",
    nombre: "Agua de la casa",
    familia: null,
    nombreEnLaFamilia: null,
    posicionEnLaFamilia: null,
  },
  {
    ...base,
    id: "pomelo",
    nombre: "Aquarius Pomelo 500 cc",
    familia: GASEOSAS,
    nombreEnLaFamilia: "Pomelo",
    posicionEnLaFamilia: 2,
  },
  {
    ...base,
    id: "coca",
    nombre: "Coca-Cola 500 cc",
    familia: GASEOSAS,
    nombreEnLaFamilia: null,
    posicionEnLaFamilia: 3,
  },
  {
    ...base,
    id: "zero",
    nombre: "Coca-Cola Zero 500 cc",
    familia: GASEOSAS,
    nombreEnLaFamilia: "Zero",
    posicionEnLaFamilia: 1,
    precio: { tipo: "BASE", importe: "2000.00" },
  },
];
const secciones = [{ id: "bebidas", nombre: "Bebidas" }] as const;
const textos = textosDeLaVenta();
const cotizacion = (): Respuesta<CotizacionDeLaVenta> => ({
  ok: true,
  dato: {
    total: { moneda: "ARS", monto: "2000.00" },
    lineas: [
      {
        precioUnitario: { moneda: "ARS", monto: "2000.00" },
        importe: { moneda: "ARS", monto: "2000.00" },
      },
    ],
  },
});

async function pantalla(lista: readonly ProductoDeLaVenta[] = productos) {
  const cotizar = vi.fn(() => Promise.resolve(cotizacion()));
  await render(
    <PantallaDeVentaRapida
      secciones={secciones}
      productos={lista}
      textos={textos}
      cotizar={cotizar}
    />,
  );
  return cotizar;
}
const renglonDeLaFamilia = () => page.getByRole("button", { name: "Gaseosas", exact: true });
const botonAgregar = () => page.getByRole("button", { name: /^Agregar( ·|$)/ });
const buscador = () => page.getByRole("searchbox", { name: "Buscar por nombre o código" });
const ultimoPedido = (cotizar: ReturnType<typeof vi.fn>) =>
  cotizar.mock.calls.at(-1)?.[0] as { lineas: readonly Record<string, unknown>[] } | undefined;

describe("VentaRapida: las familias del POS (FAM-3)", () => {
  it("la familia es UN renglón cerrado: no se ven sus productos, y el que no tiene familia sigue suelto", async () => {
    await pantalla();
    const renglon = renglonDeLaFamilia();
    await expect.element(renglon).toBeVisible();
    await expect.element(renglon).toHaveAttribute("aria-expanded", "false");
    expect(page.getByRole("button", { name: /Zero/ }).elements()).toHaveLength(0);
    expect(page.getByRole("button", { name: /Pomelo/ }).elements()).toHaveLength(0);
    await expect.element(page.getByRole("button", { name: /Agua de la casa/ })).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("al desplegar, cada producto con su nombre en la familia (o el completo si no tiene) y su precio sin cambios; tocar de nuevo lo cierra", async () => {
    await pantalla();
    await userEvent.click(renglonDeLaFamilia());
    await expect.element(renglonDeLaFamilia()).toHaveAttribute("aria-expanded", "true");
    await expect.element(page.getByRole("button", { name: "Zero $ 2.000,00" })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Pomelo $ 1.800,00" })).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Coca-Cola 500 cc $ 1.800,00" }))
      .toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.click(renglonDeLaFamilia());
    expect(page.getByRole("button", { name: /Zero/ }).elements()).toHaveLength(0);
  });

  it("al elegir un miembro la hoja y la cuenta llevan el NOMBRE COMPLETO, y se pide el producto completo al servidor", async () => {
    const cotizar = await pantalla();
    await userEvent.click(renglonDeLaFamilia());
    await userEvent.click(page.getByRole("button", { name: "Zero $ 2.000,00" }));
    await expect.element(page.getByRole("dialog", { name: "Coca-Cola Zero 500 cc" })).toBeVisible();
    await userEvent.click(botonAgregar());
    await expect.element(page.getByText("Agregado · Coca-Cola Zero 500 cc")).toBeVisible();
    expect(ultimoPedido(cotizar)).toEqual({
      lineas: [{ productoId: "zero", opcionIds: [], cantidad: "1" }],
    });
  });

  it("DOBLE TOQUE en «Agregar» de un miembro: una sola unidad", async () => {
    const cotizar = await pantalla();
    await userEvent.click(renglonDeLaFamilia());
    await userEvent.click(page.getByRole("button", { name: "Zero $ 2.000,00" }));
    const agregar = botonAgregar();
    await expect.element(agregar).toBeEnabled();
    tocar(agregar);
    tocar(agregar);
    await new Promise((r) => setTimeout(r, 250));
    expect(ultimoPedido(cotizar)?.lineas).toEqual([
      { productoId: "zero", opcionIds: [], cantidad: "1" },
    ]);
  });

  it("con algo escrito en el buscador no se agrupa y se encuentra por el nombre COMPLETO y por el CORTO", async () => {
    await pantalla();
    await userEvent.fill(buscador(), "coca");
    expect(renglonDeLaFamilia().elements()).toHaveLength(0);
    await expect.element(page.getByRole("button", { name: /Coca-Cola 500 cc/ })).toBeVisible();
    await expect.element(page.getByRole("button", { name: /Coca-Cola Zero 500 cc/ })).toBeVisible();
    await userEvent.fill(buscador(), "pomelo");
    await expect
      .element(page.getByRole("button", { name: /Aquarius Pomelo 500 cc/ }))
      .toBeVisible();
    // Una persona que escribe solo el nombre corto lo encuentra, con el nombre completo.
    await userEvent.fill(buscador(), "zero");
    await expect.element(page.getByRole("button", { name: /Coca-Cola Zero 500 cc/ })).toBeVisible();
    // Y al borrar la búsqueda vuelve el renglón de la familia, cerrado.
    await userEvent.fill(buscador(), "");
    await expect.element(renglonDeLaFamilia()).toHaveAttribute("aria-expanded", "false");
  });

  it("cerrada es una tarjeta más de la sección (mismo tamaño que un producto suelto) y no dice precio si los de sus productos difieren", async () => {
    await pantalla();
    const suelta = page.getByRole("button", { name: /Agua de la casa/ }).element();
    const familia = renglonDeLaFamilia().element();
    expect(familia.getBoundingClientRect().width).toBe(suelta.getBoundingClientRect().width);
    expect(familia.textContent).toBe("Gaseosas\u25BE");
  });

  it("con el mismo precio en todos sus productos, la tarjeta cerrada lo dice; abierta ocupa el ancho de la sección", async () => {
    const iguales = productos.map((p) =>
      p.familia === null ? p : { ...p, precio: { tipo: "BASE", importe: "1800.00" } as const },
    );
    await pantalla(iguales);
    const cerrada = page.getByRole("button", { name: "Gaseosas $ 1.800,00" });
    await expect.element(cerrada).toBeVisible();
    const ancho = cerrada.element().getBoundingClientRect().width;
    await userEvent.click(cerrada);
    expect(
      page
        .getByRole("button", { name: /^Gaseosas/ })
        .element()
        .getBoundingClientRect().width,
    ).toBeGreaterThan(ancho);
  });

  it("al desplegar los productos salen en el orden de la familia (no el alfabético ni el del servidor)", async () => {
    await pantalla();
    await userEvent.click(renglonDeLaFamilia());
    const nombres = [...document.querySelectorAll("[data-familia] ~ ul button")].map(
      (b) => b.querySelector("span")?.textContent,
    );
    expect(nombres).toEqual(["Zero", "Pomelo", "Coca-Cola 500 cc"]);
  });

  it("un producto con medidas, dentro del desplegable, dice cada medida con su precio", async () => {
    const conMedidas = productos.map((p) =>
      p.id === "pomelo"
        ? {
            ...p,
            precio: { tipo: "SEGUN_MEDIDA" } as const,
            variante: {
              grupoId: "v",
              nombre: "Tamaño",
              esTamano: true,
              opciones: [
                { id: "o1", nombre: "Chico", precio: "900.00" },
                { id: "o2", nombre: "Grande", precio: "1200.00" },
              ],
            },
          }
        : p,
    );
    await pantalla(conMedidas);
    await userEvent.click(renglonDeLaFamilia());
    await expect
      .element(
        page.getByRole("button", {
          name: "Pomelo Con opciones Chico $ 900,00 · Grande $ 1.200,00",
        }),
      )
      .toBeVisible();
  });

  it("un producto solo en su familia sale suelto con el nombre completo (sin renglón)", async () => {
    const soloUno = productos.filter((p) => p.id !== "zero" && p.id !== "coca");
    await pantalla(
      soloUno.map((p) =>
        p.id === "pomelo"
          ? { ...p, familia: null, nombreEnLaFamilia: null, posicionEnLaFamilia: null }
          : p,
      ),
    );
    expect(renglonDeLaFamilia().elements()).toHaveLength(0);
    await expect
      .element(page.getByRole("button", { name: /Aquarius Pomelo 500 cc/ }))
      .toBeVisible();
  });
});
