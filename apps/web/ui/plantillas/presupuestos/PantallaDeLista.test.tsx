import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import "../../tokens.css";
import { PantallaDeLista } from "./PantallaDeLista";

/** La lista de presupuestos en Chromium: el total se muestra como en el resto de la app («$ 1.234,50»), a partir del texto decimal. */
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

describe("la lista de presupuestos", () => {
  it("el total lleva el signo $, con miles y dos decimales", async () => {
    await render(
      <PantallaDeLista
        estado=""
        siguiente={null}
        filas={[
          {
            id: "p1",
            numero: 7,
            cliente: "Cliente de prueba",
            validezHasta: "2026-12-31",
            estado: "ENVIADO",
            vencido: false,
            total: "1234.5",
          },
        ]}
      />,
    );
    await expect.element(page.getByText("Total $ 1.234,50")).toBeVisible();
  });
});

describe("la tarjeta del presupuesto", () => {
  it("se toca en cualquier parte y abre el presupuesto; el enlace conserva su nombre y 48 px", async () => {
    await render(
      <PantallaDeLista
        estado=""
        siguiente={null}
        filas={[
          {
            id: "p1",
            numero: 7,
            cliente: "Cliente de prueba",
            validezHasta: "2026-12-31",
            estado: "ENVIADO",
            vencido: false,
            total: "1234.5",
          },
        ]}
      />,
    );
    const enlace = page.getByRole("link", { name: "Número 7 · Cliente de prueba" });
    await expect.element(enlace).toBeVisible();
    expect(enlace.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(48);
    for (const texto of ["Total $ 1.234,50", "Vale hasta 31/12/2026"]) {
      const caja = page.getByText(texto).element().getBoundingClientRect();
      expect(document.elementFromPoint(caja.left + 2, caja.top + 2)).toBe(enlace.element());
    }
    expect(getComputedStyle(enlace.element()).textDecorationLine).toBe("none");
    const peso = (t: string) => Number(getComputedStyle(page.getByText(t).element()).fontWeight);
    const color = (t: string) => getComputedStyle(page.getByText(t).element()).color;
    expect(peso("Total $ 1.234,50")).toBeGreaterThan(peso("Vale hasta 31/12/2026"));
    expect(color("Vale hasta 31/12/2026")).not.toBe(color("Total $ 1.234,50"));
  });
});
