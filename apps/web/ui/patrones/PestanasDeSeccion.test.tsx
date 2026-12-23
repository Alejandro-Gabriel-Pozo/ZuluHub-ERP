import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../pruebas/ayudas";
import { PestanasDeSeccion } from "./PestanasDeSeccion";

/** Las pestañas comunes de una sección en Chromium: un enlace por pantalla, solo la actual marcada y accesibles; las de caja y Stock la usan (sus pruebas propias siguen). */
describe("PestanasDeSeccion", () => {
  const pestanas = [
    { href: "/seccion/uno", texto: "Uno", actual: false },
    { href: "/seccion/dos", texto: "Dos", actual: true },
    { href: "/seccion/tres", texto: "Tres", actual: false },
  ];

  it("son enlaces a sus pantallas y solo la actual lleva aria-current", async () => {
    await render(<PestanasDeSeccion pestanas={pestanas} />);
    await expect
      .element(page.getByRole("link", { name: "Uno" }))
      .toHaveAttribute("href", "/seccion/uno");
    await expect
      .element(page.getByRole("link", { name: "Dos" }))
      .toHaveAttribute("aria-current", "page");
    await expect
      .element(page.getByRole("link", { name: "Uno" }))
      .not.toHaveAttribute("aria-current");
    await expect
      .element(page.getByRole("link", { name: "Tres" }))
      .not.toHaveAttribute("aria-current");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin pestañas no dibuja ningún enlace", async () => {
    await render(<PestanasDeSeccion pestanas={[]} />);
    expect(page.getByRole("link").elements()).toHaveLength(0);
  });

  it("una pestaña con cantidad la muestra al lado de su texto (los platos de una sección de la carta)", async () => {
    await render(
      <PestanasDeSeccion
        pestanas={[{ href: "/a", texto: "Entradas", actual: true, cantidad: 3 }]}
      />,
    );
    await expect.element(page.getByRole("link", { name: "Entradas 3" })).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("las pestañas no son cajas: sin borde arriba ni a los costados, y solo la actual tiene la línea de abajo a la vista", async () => {
    await render(<PestanasDeSeccion pestanas={pestanas} />);
    const estilo = (nombre: string) =>
      getComputedStyle(page.getByRole("link", { name: nombre }).element());
    expect(estilo("Uno").borderTopStyle).toBe("none");
    expect(estilo("Uno").borderLeftStyle).toBe("none");
    expect(estilo("Uno").borderBottomColor).toBe("rgba(0, 0, 0, 0)");
    expect(estilo("Dos").borderBottomColor).not.toBe("rgba(0, 0, 0, 0)");
  });
});
