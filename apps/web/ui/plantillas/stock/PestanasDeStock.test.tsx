import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { pestanasDeStock } from "./pestanas-de-stock";
import { PestanasDeStock } from "./PestanasDeStock";
import { PESTANAS_CONSTRUIDAS, RUTAS_DE_STOCK } from "./rutas-de-stock";

/** Las pestañas de Stock en Chromium (maqueta `stock.html`, 09/11/2026): solo las de pantallas construidas, la actual marcada, accesibles. */
describe("PestanasDeStock", () => {
  it("hoy son cinco enlaces (Existencias, Movimientos, Conteo, Depósitos y Lotes), con el actual marcado", async () => {
    await render(<PestanasDeStock pestanas={pestanasDeStock("movimientos")} />);
    await expect
      .element(page.getByRole("link", { name: "Existencias" }))
      .toHaveAttribute("href", "/stock/existencias");
    await expect
      .element(page.getByRole("link", { name: "Movimientos" }))
      .toHaveAttribute("aria-current", "page");
    await expect
      .element(page.getByRole("link", { name: "Conteo" }))
      .toHaveAttribute("href", "/stock/conteo");
    await expect
      .element(page.getByRole("link", { name: "Depósitos" }))
      .toHaveAttribute("href", "/stock/depositos");
    await expect
      .element(page.getByRole("link", { name: "Lotes" }))
      .toHaveAttribute("href", "/stock/lotes");
    expect(page.getByRole("link").elements()).toHaveLength(6);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("«Valorizado» y «Diferencias observadas» solo aparecen para quien puede ver costos, al final y con su ruta", async () => {
    await render(<PestanasDeStock pestanas={pestanasDeStock("valorizado", true)} />);
    await expect
      .element(page.getByRole("link", { name: "Valorizado" }))
      .toHaveAttribute("aria-current", "page");
    expect(page.getByRole("link").elements()).toHaveLength(8);
    expect(
      page
        .getByRole("link")
        .elements()
        .map((e) => e.getAttribute("href")),
    ).toContain("/stock/valorizado");
    await expect
      .element(page.getByRole("link", { name: "Diferencias observadas" }))
      .toHaveAttribute("href", "/stock/diferencias");
    expect(pestanasDeStock("existencias").some((p) => p.href === "/stock/valorizado")).toBe(false);
    expect(pestanasDeStock("existencias").some((p) => p.href === "/stock/diferencias")).toBe(false);
    // «Excepciones» (DEC-STK-025) es para quien puede mirar stock: está sin pedir costos.
    expect(pestanasDeStock("existencias").some((p) => p.href === "/stock/excepciones")).toBe(true);
  });

  it("ningún enlace lleva a una pantalla que todavía no existe (evita el 404)", async () => {
    await render(<PestanasDeStock pestanas={pestanasDeStock("depositos")} />);
    const permitidas = PESTANAS_CONSTRUIDAS.map((clave) => RUTAS_DE_STOCK[clave]);
    for (const enlace of page.getByRole("link").elements()) {
      expect(permitidas).toContain(enlace.getAttribute("href"));
    }
  });
});
