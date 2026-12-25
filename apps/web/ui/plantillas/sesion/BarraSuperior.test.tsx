import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import {
  armarLaSucursalDeLaBarra,
  type SucursalParaLaBarra,
} from "../../patrones/modelo-de-sucursal-de-la-barra";
import { SucursalDeLaBarra } from "../../patrones/SucursalDeLaBarra.cliente";
import { BarraSuperior } from "./BarraSuperior";

/**
 * La barra de arriba en Chromium: ocupa pocos renglones, el orden que se ve es el del documento, la sucursal está siempre a la vista (DEC-IDE-008) y nada se sale de la pantalla, tampoco con nombres
 * largos ni sin sucursal elegida.
 */
const una: SucursalParaLaBarra = { id: "s1", nombre: "Centro", activa: true };
const larga: SucursalParaLaBarra = {
  id: "s2",
  nombre: "Hostería de la Confluencia, sede de la costanera sobre el río Limay",
  activa: true,
};
const accion = () => Promise.resolve({ error: null });

const barra = async (empresa: string, elegibles: SucursalParaLaBarra[], efectiva: string) => {
  const armada = armarLaSucursalDeLaBarra(elegibles, efectiva);
  if (armada === null) throw new Error("se esperaba la barra");
  return await render(
    <BarraSuperior
      marca="Pedernal"
      empresa={empresa}
      hrefDeCambiarEmpresa="/empresa"
      indicadorDeSesion={null}
      sucursal={<SucursalDeLaBarra sucursal={armada} accion={accion} />}
    />,
  );
};
const raiz = () => document.querySelector("p")?.parentElement as HTMLElement;
const partes = () => [
  page.getByText("Pedernal").element(),
  page.getByRole("link", { name: "Cambiar de empresa" }).element(),
  page.getByText("Sucursal:", { exact: false }).or(page.getByRole("button")).first().element(),
];

afterEach(async () => {
  await page.viewport(390, 844);
});

describe.each([
  [390, 120],
  [1280, 64],
])("barra de arriba (%i px)", (ancho, altoMaximo) => {
  it(`con nombres cortos mide como mucho ${String(altoMaximo)} px, en el orden del documento`, async () => {
    await page.viewport(ancho, 800);
    await barra("Parador Sur", [una], "s1");
    expect(raiz().getBoundingClientRect().height).toBeLessThanOrEqual(altoMaximo);
    const cajas = partes().map((e) => e.getBoundingClientRect());
    for (let i = 1; i < cajas.length; i += 1) {
      const antes = cajas[i - 1] as DOMRect;
      const despues = cajas[i] as DOMRect;
      const mismoRenglon = despues.top < antes.bottom && antes.top < despues.bottom;
      expect(mismoRenglon ? despues.left >= antes.right : despues.top >= antes.bottom).toBe(true);
    }
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("con nombres largos, nada se sale de la pantalla y la sucursal se ve entera", async () => {
    await page.viewport(ancho, 800);
    await barra(
      "Cooperativa de Trabajo Gastronómico y Hotelero del Alto Valle",
      [larga, una],
      "s2",
    );
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    await expect.element(page.getByText(larga.nombre)).toBeVisible();
  });

  it("sin sucursal elegida pide elegir, y la lista abre dentro de la pantalla", async () => {
    await page.viewport(ancho, 800);
    await barra("Parador Sur", [una, larga], "");
    const boton = page.getByRole("button", { name: "Elegí una sucursal" });
    await expect.element(boton).toBeVisible();
    await userEvent.click(boton);
    const hoja = page.getByRole("dialog").element().getBoundingClientRect();
    expect(hoja.left).toBeGreaterThanOrEqual(0);
    expect(hoja.right).toBeLessThanOrEqual(window.innerWidth);
    expect(hoja.bottom).toBeLessThanOrEqual(window.innerHeight);
  });
});

describe.each([360, 390])("sucursal con nombre muy largo (%i px)", (ancho) => {
  it("el ícono y la flecha del botón miden lo mismo que con un nombre corto", async () => {
    await page.viewport(ancho, 800);
    const medidas = async (efectiva: SucursalParaLaBarra) => {
      const { unmount } = await barra("Parador Sur", [larga, una], efectiva.id);
      const boton = page.getByRole("button", { name: efectiva.nombre }).element();
      const anchos = [...boton.querySelectorAll(":scope > :not([class*=nombre])")].map(
        (e) => e.getBoundingClientRect().width,
      );
      await unmount();
      return anchos;
    };
    const cortas = await medidas(una);
    expect(cortas).toHaveLength(2);
    expect(await medidas(larga)).toEqual(cortas);
  });
});
