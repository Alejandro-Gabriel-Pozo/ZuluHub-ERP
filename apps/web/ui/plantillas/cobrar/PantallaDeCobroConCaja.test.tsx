import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { CobroPreparado } from "./modelo-de-cobro";
import { PantallaDeCobroConCaja } from "./PantallaDeCobroConCaja.cliente";
import { textosDeCobrar } from "./textos-de-cobrar";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const opciones = {
  medios: [
    {
      id: "m-ef",
      tipo: "EFECTIVO",
      nombre: null,
      cuentas: [],
      datosQuePide: { cupon: false, ultimos4: false, marca: false },
    },
  ],
  marcas: [],
} as never;
const DOS: CobroPreparado = {
  estado: "ELEGIR_CAJA",
  cajas: [
    { cajaId: "c1", nombre: "Caja 1", fechaAnterior: null, opciones },
    { cajaId: "c2", nombre: "Caja 2", fechaAnterior: "2026-11-15", opciones },
  ],
};

const pantalla = () => (
  <PantallaDeCobroConCaja
    cuenta={[]}
    total={{ moneda: "ARS", monto: "1000.00" }}
    preparado={DOS}
    textos={textosDeCobrar()}
    cobrar={vi.fn()}
    anular={vi.fn()}
    imprimir={vi.fn()}
    alVolver={vi.fn()}
    alNuevaVenta={vi.fn()}
  />
);

describe("cobrar con dos cajas abiertas (DEC-CAJ-175)", () => {
  it("«Cobrar» espera a que se elija; la de una jornada anterior avisa en qué caja entra; es accesible", async () => {
    await render(pantalla());
    const cobrar = page.getByRole("button", { name: "Cobrar", exact: true });
    await expect.element(cobrar).toBeDisabled();
    await userEvent.selectOptions(page.getByLabelText("Caja"), "c2");
    await expect
      .element(page.getByText("La plata entra en Caja 2, que sigue abierta desde el 15/11/2026."))
      .toBeVisible();
    await expect.element(cobrar).toBeEnabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.selectOptions(page.getByLabelText("Caja"), "c1");
    expect(page.getByText(/La plata entra en/).elements()).toHaveLength(0);
  });
});
