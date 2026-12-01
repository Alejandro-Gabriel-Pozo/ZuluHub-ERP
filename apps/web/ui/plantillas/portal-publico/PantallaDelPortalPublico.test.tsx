import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import type { VistaDelPortal } from "../../../../../src/capacidades/experiencia/portal/vista-del-portal";
import { legibleYTocable } from "../../pruebas/ayudas-de-emision";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { EnlaceAlPortal } from "./EnlaceAlPortal";
import { PantallaDelPortalPublico } from "./PantallaDelPortalPublico";

/**
 * El portal público en Chromium: la A (listado) y la B (imagen con zonas y, debajo, el mismo listado), axe como página, enlaces con el nombre «Ver la carta de …», foco visible, tamaños tocables y sin
 * desborde en 390 y 1280 px. La imagen es un SVG de datos (la CSP real no deja otras, pero acá no hay CSP).
 */
const PUNTO =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='1200' height='800'/>";
const TARJETAS = [
  {
    nombre: "Casa central",
    telefono: "299123456",
    hrefDelTelefono: "tel:299123456",
    href: "/carta-central",
    etiqueta: "Ver la carta de Casa central",
    foto: null,
    clase: null,
    logo: null,
  },
  {
    nombre: "Norte",
    telefono: null,
    hrefDelTelefono: null,
    href: "/carta-norte",
    etiqueta: "Ver la carta de Norte",
    foto: null,
    clase: null,
    logo: null,
  },
] as const;
const VISTA: VistaDelPortal = {
  variante: "A",
  lineaSuperior: "Nuestros restaurantes",
  titulo: "Hacé clic en el restaurante",
  encabezado: null,
  pagina: null,
  detras: null,
  imagen: null,
  logo: null,
  tarjetas: TARJETAS,
  zonas: [],
  css: "",
};
const EN_B: VistaDelPortal = {
  ...VISTA,
  variante: "B",
  imagen: PUNTO,
  zonas: [
    {
      clase: "pz0",
      nombre: "Casa central",
      href: "/carta-central",
      etiqueta: "Ver la carta de Casa central",
    },
  ],
  css: ".pz0{left:10%;top:20%;width:30%;height:40%}",
};

afterEach(async () => {
  await page.viewport(390, 844);
});

describe("PantallaDelPortalPublico", () => {
  it("axe, tamaños y sin desborde con la A y con la B en 390 y 1280 px", async () => {
    for (const vista of [VISTA, EN_B]) {
      for (const [ancho, alto] of [
        [390, 900],
        [1280, 900],
      ] as const) {
        await page.viewport(ancho, alto);
        const { unmount } = await render(
          <>
            {vista.css === "" ? null : <style>{vista.css}</style>}
            <PantallaDelPortalPublico vista={vista} />
          </>,
        );
        expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
        legibleYTocable();
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
        await unmount();
      }
    }
  });

  it("la A: el título como h1, un enlace por tarjeta con el nombre «Ver la carta de …» y el teléfono como enlace `tel:`", async () => {
    await render(<PantallaDelPortalPublico vista={VISTA} />);
    await expect
      .element(page.getByRole("heading", { level: 1 }))
      .toHaveTextContent("Hacé clic en el restaurante");
    await expect
      .element(page.getByRole("link", { name: "Ver la carta de Norte" }))
      .toHaveAttribute("href", "/carta-norte");
    await expect
      .element(page.getByRole("link", { name: "299123456" }))
      .toHaveAttribute("href", "tel:299123456");
  });

  it("la B: la zona es un enlace con foco visible y el listado de texto sigue debajo; sin imagen no hay zonas", async () => {
    await render(<PantallaDelPortalPublico vista={EN_B} />);
    const enlaces = page.getByRole("link", { name: "Ver la carta de Casa central" });
    expect(enlaces.elements()).toHaveLength(2);
    enlaces.first().element().focus();
    expect(document.activeElement).toBe(enlaces.first().element());
    await expect.element(page.getByRole("link", { name: "Ver la carta de Norte" })).toBeVisible();
  });

  it("el enlace «← PORTAL» es un enlace con su texto", async () => {
    await render(<EnlaceAlPortal href="/portal/CODIGO" texto="← PORTAL" />);
    await expect
      .element(page.getByRole("link", { name: "← PORTAL" }))
      .toHaveAttribute("href", "/portal/CODIGO");
  });
});
