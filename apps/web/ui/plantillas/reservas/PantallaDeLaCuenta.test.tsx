import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import "../../tokens.css";
import { armarLaCuenta, type CuentaLeida } from "./modelo-de-la-cuenta";
import { PantallaDeLaCuenta } from "./PantallaDeLaCuenta";

/** «Cuenta de la estadía» en Chromium real (DEC-RES-115). Previene: un pase mandado dos veces, un aviso que frena o un botón apagado que no dice qué pedir. */
const CUENTA: CuentaLeida = {
  habitacion: "101",
  titular: "Ana Pérez",
  entrada: "2026-12-26",
  salida: "2026-12-28",
  parteId: "c-1",
  delCliente: null,
  abierta: true,
  saldo: "1100.00",
  cargos: [
    {
      id: "a",
      fecha: "2026-12-26",
      concepto: "Alojamiento",
      ticket: null,
      esConsumo: false,
      importe: "1000.00",
      anulado: false,
    },
    {
      id: "b",
      fecha: "2026-12-26",
      concepto: null,
      ticket: 14,
      esConsumo: true,
      importe: "100.00",
      anulado: false,
    },
  ],
  noches: [
    {
      renglonId: "r2",
      noche: "2026-12-27",
      concepto: "Alojamiento",
      importe: "1000.00",
      desde: "2026-12-28",
    },
  ],
  paraPasar: ["r1"],
};
const FALTA = "Falta el documento del cliente. Puede hacer falta para facturar.";
const boton = () => page.getByRole("button", { name: "Pasar las noches a la cuenta" });

describe("PantallaDeLaCuenta", () => {
  it("muestra cargos, saldo y las noches sin pasar con desde cuándo; un doble toque manda una sola vez", async () => {
    const accion = vi.fn<AccionDeFormulario>(() => new Promise(() => undefined));
    await render(
      <PantallaDeLaCuenta cuenta={armarLaCuenta(CUENTA, "res")} pasar={{ accion, motivo: null }} />,
    );
    await expect.element(page.getByText("Ticket N.º 14")).toBeVisible();
    await expect.element(page.getByText("Saldo")).toBeVisible();
    await expect.element(page.getByText("Se puede pasar desde el 28/12/2026.")).toBeVisible();
    await expect.element(page.getByText(FALTA)).not.toBeInTheDocument();
    await userEvent.dblClick(boton());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin documento avisa con acceso a la ficha y el botón sigue; sin permiso dice cuál pedir", async () => {
    await render(
      <PantallaDeLaCuenta
        cuenta={armarLaCuenta({ ...CUENTA, delCliente: "SIN_DOCUMENTO", cargos: [] }, "res")}
        pasar={{ accion: undefined, motivo: "Pedilo a quien pasa noches." }}
      />,
    );
    await expect
      .element(page.getByRole("link", { name: FALTA }))
      .toHaveAttribute("href", "/clientes/c-1");
    await expect.element(page.getByText("Todavía no hay cargos en esta cuenta.")).toBeVisible();
    await expect.element(boton()).toBeDisabled();
    await expect.element(page.getByText("Pedilo a quien pasa noches.")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin cliente y sin cuenta manda a vincularlo en la reserva", async () => {
    await render(
      <PantallaDeLaCuenta
        cuenta={armarLaCuenta(
          { ...CUENTA, delCliente: "SIN_CLIENTE", parteId: null, abierta: false },
          "res",
        )}
      />,
    );
    await expect
      .element(page.getByRole("link", { name: "Vincular cliente" }))
      .toHaveAttribute("href", "/reservas/reserva?id=res");
  });
});
