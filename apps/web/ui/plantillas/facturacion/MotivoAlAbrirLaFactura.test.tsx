import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { ErrorDelDetalle } from "../../patrones/ErrorDelDetalle";

// Al abrir la hoja de «Facturar» desde un ticket, la página muestra el rechazo con `ErrorDelDetalle`, antes de pedir ningún dato.
describe("abrir «Facturar» en una venta con devolución", () => {
  it.each([
    ["ventas.error.ticket_con_devolucion", /anulala desde el ticket/],
    [
      "ventas.error.ticket_con_devolucion_sin_permiso",
      /pedile a alguien con el permiso «Devolver dinero de un cobro»/,
    ],
  ] as const)("%s: se lee el motivo y quién lo resuelve", async (clave, salida) => {
    await render(
      <ErrorDelDetalle
        error={{ codigo: "VENTAS_TICKET_CON_DEVOLUCION", clave, presentacion: "AVISO" }}
      />,
    );
    await expect.element(page.getByText(salida)).toBeVisible();
  });
});
