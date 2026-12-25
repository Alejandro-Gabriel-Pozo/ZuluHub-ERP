import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { armarLasCerradas } from "./modelo-de-cerradas-sin-consumo";
import { PantallaDeCerradasSinConsumo } from "./PantallaDeCerradasSinConsumo";

/** El reporte de cuentas cerradas sin consumo en Chromium (DEC-SAL-021): período, filas por jornada y persona, vacío y error; axe. */
const datos = {
  desde: "2026-12-01",
  hasta: "2026-12-24",
  filas: [
    { dia: "2026-12-23", persona: "gerente@hotel.test", cuentas: 2 },
    { dia: "2026-12-24", persona: null, cuentas: 1 },
  ],
};

describe("PantallaDeCerradasSinConsumo", () => {
  it("muestra jornada, persona y cantidad; sin nombre visible dice «No disponible»; el período viaja en el formulario; axe", async () => {
    await render(<PantallaDeCerradasSinConsumo cerradas={armarLasCerradas(datos)} />);
    await expect.element(page.getByRole("cell", { name: "gerente@hotel.test" })).toBeVisible();
    await expect.element(page.getByRole("cell", { name: "No disponible" })).toBeVisible();
    await expect.element(page.getByRole("cell", { name: "23/12/2026" })).toBeVisible();
    await expect.element(page.getByRole("columnheader", { name: "Cuentas" })).toBeVisible();
    await expect.element(page.getByLabelText("Desde")).toHaveValue("2026-12-01");
    await expect.element(page.getByLabelText("Hasta")).toHaveValue("2026-12-24");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("un período sin cuentas lo dice y no arma tabla", async () => {
    await render(
      <PantallaDeCerradasSinConsumo cerradas={armarLasCerradas({ ...datos, filas: [] })} />,
    );
    expect(page.getByRole("table").elements()).toHaveLength(0);
  });

  it("con las fechas al revés queda el filtro para corregirlas, lo dice y no arma tabla; axe", async () => {
    await render(
      <PantallaDeCerradasSinConsumo
        cerradas={armarLasCerradas({
          desde: "2026-12-24",
          hasta: "2026-12-01",
          filas: [],
          fechasInvertidas: true,
        })}
      />,
    );
    await expect.element(page.getByText("La fecha «desde» es posterior a «hasta».")).toBeVisible();
    await expect.element(page.getByLabelText("Desde")).toHaveValue("2026-12-24");
    await expect.element(page.getByLabelText("Hasta")).toBeInvalid();
    await expect.element(page.getByRole("button", { name: "Aplicar filtros" })).toBeEnabled();
    expect(page.getByRole("table").elements()).toHaveLength(0);
    expect(page.getByText("Sin resultados").elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin lectura va solo el error", async () => {
    await render(<PantallaDeCerradasSinConsumo cerradas={null} error={<p>falló</p>} />);
    await expect.element(page.getByText("falló")).toBeVisible();
    expect(page.getByRole("button").elements()).toHaveLength(0);
  });
});
