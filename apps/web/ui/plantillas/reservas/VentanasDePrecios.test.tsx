import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { VentanaDePrecios } from "./VentanasDePrecios.cliente";

/**
 * «Precios» ante un rechazo del servidor, en Chromium real. Previene: que se borre lo escrito cuando hay otro guardado en curso (el texto dice que no se pierde nada) y que, tras «Otra
 * persona cambió esta tarifa», reabrir muestre los datos viejos.
 */
const router = { refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const EN_GUARDADO =
  "Otra persona está guardando cambios en esta tarifa. Esperá unos minutos y reintentá: no se pierde nada.";
const CAMBIO = "Otra persona cambió esta tarifa. Volvé a abrirla.";

const ventana = (guardar: Parameters<typeof VentanaDePrecios>[0]["guardar"]) => (
  <VentanaDePrecios
    fechas="Del 1 al 31 de enero"
    grilla={{
      titulo: "Precios",
      concepto: "Concepto",
      sinPrecio: "Sin precio",
      sinCargo: "Sin cargo",
    }}
    textos={{ guardar: "Guardar", cancelar: "Cancelar", cerrar: "Cerrar" } as never}
    conceptos={[
      {
        productoId: "p-1",
        producto: "Alojamiento",
        tipos: [
          {
            categoriaId: "c-1",
            nombre: "Doble",
            celdas: [
              {
                id: "celda-1",
                etiqueta: "2 adultos",
                importe: "50000",
                muestra: "$ 50.000",
                cambio: {
                  categoriaId: "c-1",
                  productoId: "p-1",
                  clave: "ADULTOS",
                  adultos: 2,
                  armadoId: null,
                },
              },
            ],
          },
        ],
      },
    ]}
    guardar={guardar}
  />
);
const abrir = () => page.getByRole("button", { name: "Precios" }).click();
const casilla = () => page.getByLabelText("2 adultos");

describe("precios de una temporada: rechazos del servidor", () => {
  beforeEach(() => router.refresh.mockClear());

  it("con otro guardado en curso lo dice, conserva lo escrito y reintentar manda lo mismo", async () => {
    const guardar = vi.fn((cambios: readonly { importe: string | null }[]) => {
      void cambios;
      return Promise.resolve({ error: errorDeCodigo("RESERVAS_TARIFA_EN_GUARDADO") });
    });
    await render(ventana(guardar));
    await abrir();
    await casilla().fill("60000");
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect.element(page.getByText(EN_GUARDADO)).toBeVisible();
    await expect.element(casilla()).toHaveValue("60.000,00");
    await page.getByRole("button", { name: "Guardar" }).click();
    await vi.waitFor(() => expect(guardar).toHaveBeenCalledTimes(2));
    expect(guardar.mock.calls[1]?.[0]).toEqual(guardar.mock.calls[0]?.[0]);
    await page.getByRole("button", { name: "Cancelar" }).click();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("si la tarifa cambió lo dice y, al cerrar, la página vuelve a pedir los datos", async () => {
    await render(
      ventana(() => Promise.resolve({ error: errorDeCodigo("RESERVAS_TARIFA_CAMBIO") })),
    );
    await abrir();
    await casilla().fill("60000");
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect.element(page.getByText(CAMBIO)).toBeVisible();
    expect(router.refresh).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Cancelar" }).click();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});
