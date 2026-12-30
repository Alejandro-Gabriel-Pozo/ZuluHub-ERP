import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { ID } from "../../pruebas/ayudas-de-anulacion";
import { AvisoDeNotaEnTramite } from "./AvisoDeNotaEnTramite";

describe("todo lo que falta está en trámite", () => {
  it("dice cuánto, con «Volver» al comprobante, y es accesible", async () => {
    await render(<AvisoDeNotaEnTramite comprobanteId={ID} importe="121.00" />);
    await expect
      .element(page.getByText(/Hay una nota de crédito de \$\s121,00 en trámite en ARCA\./))
      .toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Volver" }))
      .toHaveAttribute("href", `/facturacion/comprobantes/${ID}`);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});
