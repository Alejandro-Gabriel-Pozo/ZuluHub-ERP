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
      "Ticket N.º 2$\u00a01.000,00Cargado a la habitación 105 · 21:14",
      "Ticket N.º 1$\u00a01.000,00Por cobrar · 21:14",
    ]);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it.each(["24px", "28px"])(
    "en un celular de 360 y con letra de %s ninguna fila corre la página ni separa «$» de la cifra",
    async (grande) => {
      await page.viewport(360, 800);
      const letra = document.documentElement.style.fontSize;
      document.documentElement.style.fontSize = grande;
      const saldado = {
        cobrado: monto("500.00"),
        notaDeCredito: monto("0.00"),
        compensado: monto("20000.00"),
      };
      try {
        await render(
          <DetalleDelServicio
            textos={textosDelServicio()}
            detalle={{
              servicio: {
                servicioId: "s-1",
                numero: 2,
                fechaNegocio: "2026-12-25",
                estado: "CERRADO",
                abiertoEn: "2026-12-25T23:00:00.000Z",
                abiertoPor: null,
                cerradoEn: "2026-12-26T03:00:00.000Z",
                cerradoPor: null,
              },
              totalCobrado: monto("1234567.89"),
              tickets: [
                ticket(5, { cargadoAHabitacion: { habitacion: "105" } }),
                ticket(4, { saldado }),
                ticket(3, { saldado: { ...saldado, cobrado: monto("0.00") } }),
                ticket(2, { estado: "COBRADO", totalVigente: monto("20500.00") }),
                ticket(1),
              ],
              siguiente: null,
            }}
          />,
        );
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
        for (const enlace of page.getByRole("link", { name: /Ticket/ }).elements()) {
          const borde = enlace.getBoundingClientRect().right;
          for (const parte of enlace.querySelectorAll("span"))
            expect(parte.getBoundingClientRect().right).toBeLessThanOrEqual(borde);
          expect(enlace.scrollWidth).toBeLessThanOrEqual(enlace.clientWidth);
        }
        expect(document.body.textContent).not.toContain("$ ");
        expect(document.body.textContent).toContain("$\u00a01.234.567,89");
        expect(await violacionesDeAccesibilidad()).toEqual([]);
      } finally {
        document.documentElement.style.fontSize = letra;
        await page.viewport(390, 844);
      }
    },
  );
});
