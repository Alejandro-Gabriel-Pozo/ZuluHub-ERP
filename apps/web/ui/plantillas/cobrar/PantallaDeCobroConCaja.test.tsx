import type { ComponentProps } from "react";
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

const pantalla = (
  cobrar: ComponentProps<typeof PantallaDeCobroConCaja>["cobrar"] = vi.fn(),
  cuentaExistente?: { cuentaId: string },
) => (
  <PantallaDeCobroConCaja
    cuenta={[]}
    total={{ moneda: "ARS", monto: "1000.00" }}
    preparado={DOS}
    textos={textosDeCobrar()}
    cobrar={cobrar}
    cuentaExistente={cuentaExistente}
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
    // Cambiar de caja conserva lo escrito.
    await userEvent.fill(page.getByLabelText("Importe"), "1500");
    await userEvent.selectOptions(page.getByLabelText("Caja"), "c1");
    await vi.waitFor(() => {
      expect((page.getByLabelText("Importe").element() as HTMLInputElement).value).toMatch(
        /^1\.500/,
      );
    });
    expect(page.getByText(/La plata entra en/).elements()).toHaveLength(0);
  });

  it("si el servidor responde un error inesperado no se sabe si entró: la caja queda trabada y el reintento lleva la MISMA clave", async () => {
    const cobrar = vi.fn<ComponentProps<typeof PantallaDeCobroConCaja>["cobrar"]>(() =>
      Promise.resolve({
        ok: false,
        error: { codigo: "ERROR_INTERNO", clave: "error.inesperado", presentacion: "INESPERADO" },
      }),
    );
    await render(pantalla(cobrar, { cuentaId: "0b0b0b0b-1111-4222-8333-444444444444" }));
    await userEvent.selectOptions(page.getByLabelText("Caja"), "c1");
    await userEvent.click(page.getByRole("button", { name: "Cobrar", exact: true }));
    await expect.element(page.getByLabelText("Caja")).toBeDisabled();
    await vi.waitFor(() => expect(cobrar.mock.calls.length).toBeGreaterThanOrEqual(2), {
      timeout: 8000,
    });
    await expect.element(page.getByLabelText("Caja")).toBeDisabled();
    const claves = cobrar.mock.calls.map(
      ([p]) => (p as { claveIdempotencia: string }).claveIdempotencia,
    );
    expect(new Set(claves).size).toBe(1);
  });

  it("el rechazo de una caja se va al elegir la otra", async () => {
    const cobrar = vi.fn<ComponentProps<typeof PantallaDeCobroConCaja>["cobrar"]>(() =>
      Promise.resolve({
        ok: false,
        error: {
          codigo: "VENTAS_CAJA_EN_CIERRE",
          clave: "ventas.error.caja_en_cierre",
          presentacion: "AVISO",
        },
      }),
    );
    await render(pantalla(cobrar, { cuentaId: "0b0b0b0b-1111-4222-8333-444444444444" }));
    await userEvent.selectOptions(page.getByLabelText("Caja"), "c1");
    await userEvent.click(page.getByRole("button", { name: "Cobrar", exact: true }));
    await expect.element(page.getByText(/La caja está en cierre/)).toBeVisible();
    await userEvent.selectOptions(page.getByLabelText("Caja"), "c2");
    await vi.waitFor(() => {
      expect(page.getByText(/La caja está en cierre/).elements()).toHaveLength(0);
    });
    await expect.element(page.getByRole("button", { name: "Cobrar", exact: true })).toBeEnabled();
  });
});
