import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { MesaSinCuentaParaCobrar } from "./MesaSinCuentaParaCobrar";

/** La mesa recargada sin cuenta para cobrar (DEC-VEN-169). Previene: que se cobre de nuevo una mesa que se acaba de cobrar. */
describe("mesa sin cuenta para cobrar", () => {
  it("con permiso para ver ventas, lleva a «Tickets del día» y al salón; es accesible", async () => {
    await render(<MesaSinCuentaParaCobrar permisoQueFalta={null} />);
    await expect
      .element(page.getByText(/buscá el ticket en Tickets del día antes de cobrar de nuevo/))
      .toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Tickets del día" }))
      .toHaveAttribute("href", "/ventas/tickets-del-dia");
    await expect.element(page.getByRole("link", { name: "Volver" })).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin el permiso, dice a quién pedírselo y no ofrece el enlace", async () => {
    await render(<MesaSinCuentaParaCobrar permisoQueFalta="Ver ventas" />);
    await expect.element(page.getByText(/con el permiso «Ver ventas»/)).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Tickets del día" }))
      .not.toBeInTheDocument();
    await expect.element(page.getByRole("link", { name: "Volver" })).toBeVisible();
  });
});
