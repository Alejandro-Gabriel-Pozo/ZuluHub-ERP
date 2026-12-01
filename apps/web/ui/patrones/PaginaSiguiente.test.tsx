import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../pruebas/ayudas";
import { PaginaSiguiente } from "./PaginaSiguiente";

/** El enlace «Página siguiente» en Chromium: un enlace a la página que sigue, o nada en la última. */
describe("PaginaSiguiente", () => {
  it("con enlace es un enlace a la página que sigue, accesible", async () => {
    await render(
      <PaginaSiguiente enlace={{ texto: "Página siguiente", href: "/lista?despues=c1" }} />,
    );
    await expect
      .element(page.getByRole("link", { name: "Página siguiente" }))
      .toHaveAttribute("href", "/lista?despues=c1");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("en la última página (sin enlace) no dibuja nada", async () => {
    await render(<PaginaSiguiente enlace={null} />);
    expect(page.getByRole("link").elements()).toHaveLength(0);
  });
});
