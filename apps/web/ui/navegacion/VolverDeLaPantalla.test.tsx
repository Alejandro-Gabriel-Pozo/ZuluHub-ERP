import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../pruebas/ayudas";
import { ArmazonDeOperacion } from "../plantillas/sesion/ArmazonDeOperacion";
import { VolverDeLaPantalla } from "./VolverDeLaPantalla.cliente";

/**
 * «‹ Volver» junto al título en Chromium: es un enlace al padre con la palabra visible, del alto del botón del menú y sin tocarlo, el foco va menú → Volver → contenido, y un título largo o sin espacios no ensancha la
 * página (ni con la letra del equipo ni con una ancha).
 */
const lugar = vi.hoisted(() => ({ ruta: "/catalogo/productos/p1", consulta: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => lugar.ruta,
  useSearchParams: () => new URLSearchParams(lugar.consulta),
}));

const LETRAS = ["system-ui", '"DejaVu Sans", Verdana, sans-serif'];

const pantalla = (titulo: string) =>
  render(
    <ArmazonDeOperacion
      titulo={titulo}
      marca="Pedernal"
      empresa="Parador Sur"
      volver={<VolverDeLaPantalla />}
    >
      <a href="#x">Primero del contenido</a>
    </ArmazonDeOperacion>,
  );
const flecha = () => page.getByRole("link", { name: "Volver" });
const menu = () => document.querySelector("h1")?.parentElement?.querySelector("button") as Element;

afterEach(async () => {
  lugar.ruta = "/catalogo/productos/p1";
  document.documentElement.style.removeProperty("--tipo-familia-cuerpo");
  await page.viewport(390, 844);
});

const caja = (el: Element | null) => (el as Element).getBoundingClientRect();
const titulo = () => document.querySelector("h1") as Element;

describe.each([360, 390, 768, 1280])("«‹ Volver» (%i px)", (ancho) => {
  it("es un enlace al padre, con la palabra visible una sola vez, de 48 px de alto y a 12 px del menú", async () => {
    await page.viewport(ancho, 800);
    await pantalla("Editar producto");
    await expect.element(flecha()).toHaveAttribute("href", "/catalogo/productos");
    const enlace = flecha().element();
    expect(enlace.textContent).toBe("Volver");
    expect(enlace.hasAttribute("aria-label")).toBe(false);
    expect(caja(enlace).height).toBe(48);
    expect(Math.round(caja(enlace).left - caja(menu()).right)).toBe(12);
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
  });

  it("hasta 40rem el título va abajo, a todo el ancho; más ancho, en el mismo renglón", async () => {
    await page.viewport(ancho, 800);
    await pantalla("Editar producto");
    const enlace = flecha().element();
    if (ancho <= 640) {
      expect(caja(titulo()).top).toBeGreaterThanOrEqual(caja(enlace).bottom);
      expect(caja(titulo()).left).toBe(caja(menu()).left);
    } else {
      expect(caja(titulo()).left).toBeGreaterThanOrEqual(caja(enlace).right);
      expect(caja(titulo()).top).toBeLessThan(caja(enlace).bottom);
    }
  });

  it.each(LETRAS)(
    "con un correo largo de título y letra %s, la página no se ensancha",
    async (letra) => {
      document.documentElement.style.setProperty("--tipo-familia-cuerpo", letra);
      await page.viewport(ancho, 800);
      await pantalla("mariaalejandrafernandez@hosteriadellago.example");
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    },
  );
});

describe("la flecha de volver con el teclado", () => {
  it("el foco va del menú a «Volver» y de ahí al contenido, con contorno visible", async () => {
    await pantalla("Editar producto");
    (menu() as HTMLElement).focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(flecha().element());
    expect(getComputedStyle(flecha().element()).outlineStyle).toBe("solid");
    // El contorno queda dentro de la flecha: no llega al título, que empieza donde ella termina.
    const estilo = getComputedStyle(flecha().element());
    expect(parseFloat(estilo.outlineOffset) + parseFloat(estilo.outlineWidth)).toBeLessThanOrEqual(
      0,
    );
    expect(document.querySelector("h1")?.getBoundingClientRect().left).toBeGreaterThanOrEqual(
      flecha().element().getBoundingClientRect().right,
    );
    await userEvent.tab();
    expect(document.activeElement?.textContent).toBe("Primero del contenido");
  });
});

describe("con la letra del navegador en 24 px", () => {
  afterEach(() => {
    document.documentElement.style.removeProperty("font-size");
  });

  it.each([360, 390, 1280])("a %i px: el alto crece, la palabra no se parte y no hay desborde", async (ancho) => {
    document.documentElement.style.setProperty("font-size", "24px");
    await page.viewport(ancho, 800);
    await pantalla("Corregir la numeración del punto de venta");
    const enlace = flecha().element();
    expect(caja(enlace).height).toBe(72);
    expect(caja(enlace).right).toBeLessThanOrEqual(window.innerWidth);
    expect(enlace.scrollWidth).toBeLessThanOrEqual(enlace.clientWidth);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  });
});

describe("sin flecha, el encabezado no cambia", () => {
  it("a 390 px el título sigue en el renglón del menú", async () => {
    lugar.ruta = "/catalogo/productos";
    await page.viewport(390, 844);
    await pantalla("Productos");
    expect(caja(titulo()).left).toBeGreaterThan(caja(menu()).right);
  });
});

describe("dónde no hay flecha", () => {
  it.each(["/catalogo/productos", "/compras/nueva", "/configuracion-fiscal/puntos-de-venta", "/"])(
    "%s no la lleva",
    async (ruta) => {
      lugar.ruta = ruta;
      await pantalla("Pantalla");
      expect(flecha().elements()).toHaveLength(0);
    },
  );
});
