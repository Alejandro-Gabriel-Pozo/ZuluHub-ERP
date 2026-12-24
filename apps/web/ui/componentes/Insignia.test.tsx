import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../pruebas/ayudas";
import { Insignia } from "./Insignia";

describe("Insignia", () => {
  it.each(["peligro", "exito", "aviso", "info", "neutro"] as const)(
    "%s: sin violaciones (contraste incluido) y con texto",
    async (tono) => {
      await render(<Insignia tono={tono}>Estado</Insignia>);
      await expect.element(page.getByText("Estado")).toBeVisible();
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    },
  );

  it.each(["peligro", "exito", "aviso", "info"] as const)(
    "%s: el estado no se dice solo con color, lleva un ícono además del texto",
    async (tono) => {
      const { container } = await render(<Insignia tono={tono}>Estado</Insignia>);
      expect(container.querySelector("svg")).not.toBeNull();
      expect(container.textContent).toBe("Estado");
    },
  );

  it("la neutra no tiene ícono: no afirma ningún estado", async () => {
    const { container } = await render(<Insignia tono="neutro">Borrador</Insignia>);
    expect(container.querySelector("svg")).toBeNull();
  });

  it("aria snapshot: el nombre es el texto", async () => {
    await render(
      <ul>
        <li>
          <Insignia tono="exito">Cobrado</Insignia>
        </li>
      </ul>,
    );
    await expect.element(page.getByRole("list")).toMatchAriaInlineSnapshot(`
      - list:
        - listitem: Cobrado
    `);
  });
});

describe("la insignia en una columna", () => {
  it("mide lo que dice, sin estirarse, y no lleva borde", async () => {
    await render(
      <div style={{ display: "flex", flexDirection: "column", width: "20rem" }}>
        <Insignia tono="exito">Cobrado</Insignia>
      </div>,
    );
    const insignia = document.querySelector("[data-tono]") as HTMLElement;
    const columna = insignia.parentElement as HTMLElement;
    expect(insignia.getBoundingClientRect().width).toBeLessThan(
      columna.getBoundingClientRect().width / 2,
    );
    expect(getComputedStyle(insignia).borderTopStyle).toBe("none");
  });
});

describe.each(["system-ui", '"DejaVu Sans", Verdana, sans-serif'])(
  "la insignia neutra sin borde (letra %s)",
  (letra) => {
    it("sobre la superficie gris no tiene el mismo color de fondo que su contenedor, y se lee", async () => {
      document.documentElement.style.setProperty("--tipo-familia-cuerpo", letra);
      await render(
        <div style={{ background: "var(--color-superficie)" }}>
          <Insignia tono="neutro">Pendiente</Insignia>
        </div>,
      );
      const insignia = document.querySelector("[data-tono]") as HTMLElement;
      const fondo = getComputedStyle(insignia).backgroundColor;
      expect(fondo).not.toBe(
        getComputedStyle(insignia.parentElement as HTMLElement).backgroundColor,
      );
      expect(fondo).not.toBe("rgba(0, 0, 0, 0)");
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      document.documentElement.style.removeProperty("--tipo-familia-cuerpo");
    });
  },
);
