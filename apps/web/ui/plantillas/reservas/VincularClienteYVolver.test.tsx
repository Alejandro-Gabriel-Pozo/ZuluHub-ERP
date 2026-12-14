import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { VincularClienteYVolver } from "./VincularClienteYVolver.cliente";

/**
 * La página de vuelta de Clientes en Chromium real (DEC-RES-048): ejecuta la acción UNA sola vez al montarse (aunque se vuelva a dibujar) y, si salió bien o falló sin respuesta, navega a la ficha de la
 * reserva; si el servidor rechaza, muestra el mensaje general con el enlace a la ficha en lugar de navegar. Previene: una acción mandada dos veces y un rechazo silencioso.
 */
const DESTINO = "/reservas/reserva?id=r1";
const irA = vi.hoisted(() => vi.fn<(direccion: string) => void>());
vi.mock("../../navegacion/ir-a", () => ({ irA }));

afterEach(() => {
  irA.mockClear();
});

describe("VincularClienteYVolver", () => {
  it("ejecuta la acción una sola vez y navega a la ficha de la reserva", async () => {
    const accion = vi.fn(() => Promise.resolve({ error: null }));
    const { rerender } = await render(
      <VincularClienteYVolver accion={accion} destino={DESTINO} textoDeVolver="Volver" />,
    );
    await rerender(
      <VincularClienteYVolver accion={accion} destino={DESTINO} textoDeVolver="Volver" />,
    );
    await vi.waitFor(() => expect(irA.mock.calls).toEqual([[DESTINO]]));
    expect(accion).toHaveBeenCalledTimes(1);
  });

  it("si el servidor rechaza, no navega: muestra el mensaje general y el enlace «Volver» a la ficha; pasa axe", async () => {
    const accion = vi.fn(() =>
      Promise.resolve({ error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") }),
    );
    await render(
      <VincularClienteYVolver accion={accion} destino={DESTINO} textoDeVolver="Volver" />,
    );
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Volver" }))
      .toHaveAttribute("href", DESTINO);
    expect(irA).not.toHaveBeenCalled();
    expect(accion).toHaveBeenCalledTimes(1);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("si la acción falla sin respuesta (se cae la conexión), igual termina en la ficha", async () => {
    const accion = vi.fn(() => Promise.reject(new Error("sin red")));
    await render(
      <VincularClienteYVolver accion={accion} destino={DESTINO} textoDeVolver="Volver" />,
    );
    await vi.waitFor(() => expect(irA.mock.calls).toEqual([[DESTINO]]));
  });
});
