import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { armarLasCortesias } from "./modelo-de-cortesias";
import { PantallaDeCortesias } from "./PantallaDeCortesias";

/** «Cortesías» en Chromium real: la tabla por jornada y persona, el período en un formulario GET y sin resultados; pasa axe. */
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const PERIODO = { desde: "2026-12-01", hasta: "2026-12-23" };

describe("«Cortesías»", () => {
  it("dibuja el período y las filas, y el formulario manda «desde» y «hasta» por la dirección", async () => {
    await render(
      <PantallaDeCortesias
        cortesias={armarLasCortesias({
          ...PERIODO,
          filas: [{ dia: "2026-12-02", persona: "ana@hotel.com", noches: 2 }],
        })}
      />,
    );
    await expect
      .element(page.getByRole("row", { name: "02/12/2026 ana@hotel.com 2 noches" }))
      .toBeVisible();
    const formulario = page
      .getByRole("button", { name: "Aplicar filtros" })
      .element()
      .closest("form");
    expect(formulario?.getAttribute("method")).toBe("get");
    expect(Object.fromEntries(new FormData(formulario as HTMLFormElement))).toEqual(PERIODO);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin filas dice «Sin resultados» y no dibuja la tabla", async () => {
    await render(<PantallaDeCortesias cortesias={armarLasCortesias({ ...PERIODO, filas: [] })} />);
    await expect.element(page.getByText("Sin resultados")).toBeVisible();
    expect(document.querySelector("table")).toBeNull();
  });

  it("con las fechas al revés queda el filtro para corregirlas, lo dice y no arma tabla; axe", async () => {
    await render(
      <PantallaDeCortesias
        cortesias={armarLasCortesias({
          desde: "2026-12-23",
          hasta: "2026-12-01",
          filas: [],
          fechasInvertidas: true,
        })}
      />,
    );
    await expect.element(page.getByText("La fecha «desde» es posterior a «hasta».")).toBeVisible();
    await expect.element(page.getByLabelText("Desde")).toHaveValue("2026-12-23");
    await expect.element(page.getByLabelText("Hasta")).toBeInvalid();
    await expect.element(page.getByRole("button", { name: "Aplicar filtros" })).toBeEnabled();
    expect(document.querySelector("table")).toBeNull();
    expect(page.getByText("Sin resultados").elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});
