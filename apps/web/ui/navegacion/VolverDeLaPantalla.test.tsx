import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../pruebas/ayudas";
import { ArmazonDeOperacion } from "../plantillas/sesion/ArmazonDeOperacion";
import { VolverDeLaPantalla } from "./VolverDeLaPantalla.cliente";

/**
 * La flecha «‹» junto al título en Chromium: es un enlace al padre, mide como el botón del menú y no lo toca, el foco va menú → Volver → contenido, y un título largo o sin espacios no ensancha la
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

describe.each([360, 390, 1280])("la flecha de volver (%i px)", (ancho) => {
  it("es un enlace al padre, de 48 px, a 12 px del menú y antes del título", async () => {
    await page.viewport(ancho, 800);
    await pantalla("Editar producto");
    await expect.element(flecha()).toHaveAttribute("href", "/catalogo/productos");
    const volver = flecha().element().getBoundingClientRect();
    const boton = menu().getBoundingClientRect();
    expect([volver.width, volver.height]).toEqual([48, 48]);
    expect([boton.width, boton.height]).toEqual([48, 48]);
    expect(Math.round(volver.left - boton.right)).toBe(12);
    expect(document.querySelector("h1")?.getBoundingClientRect().left).toBeGreaterThanOrEqual(
      volver.right,
    );
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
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

describe("dónde no hay flecha", () => {
  it.each([
    "/catalogo/productos",
    "/compras",
    "/configuracion-fiscal/puntos-de-venta",
    "/stock/movimientos",
    "/salon/cuenta/m1",
    "/",
  ])("%s no la lleva", async (ruta) => {
    lugar.ruta = ruta;
    await pantalla("Pantalla");
    expect(flecha().elements()).toHaveLength(0);
  });
});
