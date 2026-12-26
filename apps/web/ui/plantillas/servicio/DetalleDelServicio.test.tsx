import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import "../../tokens.css";
import { DetalleDelServicio } from "./DetalleDelServicio";
import type { DetalleDelServicioParaLaPantalla } from "./modelo-del-servicio";
import { textosDelServicio } from "./textos-del-servicio";

/** El detalle de un servicio en Chromium real. Previene: un ticket cargado a una habitación que se lee «Por cobrar», como si el bar tuviera que cobrarlo. */
const monto = (m: string) => ({ moneda: "ARS", monto: m });
const ticket = (
  numero: number,
  cambios: Partial<DetalleDelServicioParaLaPantalla["tickets"][number]> = {},
): DetalleDelServicioParaLaPantalla["tickets"][number] => ({
  ticketId: `0b0b0b0b-1111-4222-8333-44444444444${String(numero)}`,
  numero,
  estado: "EMITIDO",
  totalVigente: monto("1000.00"),
  totalCobrado: monto("0.00"),
  emitidoEn: "2026-12-26T00:14:00.000Z",
  ...cambios,
});

describe("DetalleDelServicio", () => {
  it("el ticket cargado a una habitación dice a cuál y no «Por cobrar»; el que sí está sin cobrar, «Por cobrar»", async () => {
    await render(
      <DetalleDelServicio
        textos={textosDelServicio()}
        detalle={{
          servicio: {
            servicioId: "s-1",
            numero: 2,
            fechaNegocio: "2026-12-25",
            estado: "ABIERTO",
            abiertoEn: "2026-12-25T23:00:00.000Z",
            abiertoPor: null,
            cerradoEn: null,
            cerradoPor: null,
          },
          totalCobrado: monto("0.00"),
          tickets: [ticket(2, { cargadoAHabitacion: { habitacion: "105" } }), ticket(1)],
          siguiente: null,
        }}
      />,
    );
    await expect.element(page.getByText(/Cargado a la habitación 105/)).toBeVisible();
    const filas = page
      .getByRole("link", { name: /Ticket/ })
      .elements()
      .map((e) => e.textContent);
    expect(filas).toEqual([
      "Ticket N.º 2$ 1.000,00Cargado a la habitación 105 · 21:14",
      "Ticket N.º 1$ 1.000,00Por cobrar · 21:14",
    ]);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});
