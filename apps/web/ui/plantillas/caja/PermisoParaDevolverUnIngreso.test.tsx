import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { ProveedorDelPermisoDeDevolver } from "../../patrones/PermisoDeDevolver.cliente";
import { ListaDeIngresos } from "./ListaDeIngresos.cliente";
import type { IngresoListado } from "./modelo-de-ingreso-de-dinero";

/** «Devolver» un ingreso sin el permiso (DEC-PAN-138): apagado y el motivo a la vista, sin tocar nada, en el celular y en la computadora. */
const MOTIVO =
  "No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «Devolver dinero de un cobro».";

const INGRESO = {
  id: "i1",
  importe: { moneda: "ARS", monto: "1000.00" },
  devuelto: { moneda: "ARS", monto: "0.00" },
  concepto: "Seña",
  quienPago: "Pérez",
  anulado: false,
  medios: [],
} as unknown as IngresoListado;

const nunca = () => Promise.reject(new Error("no se llama"));

describe("«Devolver» un ingreso según el permiso", () => {
  it.each([390, 1280])("a %i px: apagado, con el permiso a pedir escrito debajo", async (ancho) => {
    await page.viewport(ancho, 844);
    await render(
      <ProveedorDelPermisoDeDevolver permiso={{ permitida: false, motivo: MOTIVO }}>
        <ListaDeIngresos
          cajaId="c1"
          medios={[]}
          ingresos={[INGRESO]}
          anular={nunca}
          devolver={nunca}
          alCambiar={vi.fn()}
        />
      </ProveedorDelPermisoDeDevolver>,
    );
    await expect.element(page.getByRole("button", { name: "Devolver" })).toBeDisabled();
    await expect.element(page.getByText(MOTIVO)).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Anular" })).toBeEnabled();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});
