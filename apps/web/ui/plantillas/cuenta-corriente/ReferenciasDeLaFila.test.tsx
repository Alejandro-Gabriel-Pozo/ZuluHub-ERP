import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { LlegadaAlMovimiento } from "./LlegadaAlMovimiento.cliente";
import { armarLasReferencias } from "./modelo-de-referencias";
import { ReferenciasDeLaFila } from "./ReferenciasDeLaFila";

/** Lo que cubrió cada cobro en la ficha de la cuenta, y la llegada a una fila desde una factura, en Chromium. */
const pesos = (monto: string) => ({ moneda: "ARS", monto });
const factura = (id: string, numero: string, enlace: boolean) => ({
  destino: "FACTURA" as const,
  id,
  tipo: "FACTURA_B",
  numero,
  enlace,
});
const ANCLA = "mov-00000000-0000-7000-8000-000000000001";

const REFERENCIAS = armarLasReferencias({
  documento: null,
  cubre: [
    { documento: factura("a", "00001-00000012", true), importe: pesos("121.00"), vigente: true },
    { documento: factura("b", "00001-00000013", false), importe: pesos("60.50"), vigente: false },
    {
      documento: { destino: "TICKET", id: "t", tipo: null, numero: "7", enlace: true },
      importe: pesos("10.00"),
      vigente: true,
    },
  ],
  quedaAFavor: pesos("29.00"),
});

afterEach(async () => {
  window.history.replaceState(null, "", window.location.pathname);
  document.documentElement.style.fontSize = "";
  await page.viewport(390, 844);
});

describe("lo que cubrió un cobro", () => {
  it.each([
    [390, "16px"],
    [360, "28px"],
  ])(
    "a %i px con letra %s: enlaces solo con permiso, de dedo y accesibles",
    async (ancho, letra) => {
      await page.viewport(ancho, 1600);
      document.documentElement.style.fontSize = letra;
      await render(<ReferenciasDeLaFila referencias={REFERENCIAS} />);
      await expect.element(page.getByText("Cubre:")).toBeVisible();
      await expect.element(page.getByText("Quedó a favor $ 29,00")).toBeVisible();
      const enlaces = page.getByRole("link").elements();
      expect(enlaces.map((e) => e.getAttribute("href"))).toEqual([
        "/facturacion/comprobantes/a",
        "/ventas/tickets-del-dia/t",
      ]);
      for (const e of enlaces) expect(e.getBoundingClientRect().height).toBeGreaterThanOrEqual(48);
      // Sin permiso se ve igual, sin enlace; lo deshecho queda a la vista y lo dice.
      const deshecho = page.getByRole("listitem").elements()[1];
      expect(deshecho?.textContent).toContain("Factura B 00001-00000013");
      expect(deshecho?.textContent).toContain("Anulado");
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    },
  );

  it("al llegar apuntando a un movimiento, su fila recibe el foco", async () => {
    window.history.replaceState(null, "", `#${ANCLA}`);
    await render(
      <>
        <LlegadaAlMovimiento />
        <table>
          <tbody>
            <tr id={ANCLA} tabIndex={-1}>
              <td>Cobranza</td>
            </tr>
          </tbody>
        </table>
      </>,
    );
    await expect.poll(() => document.activeElement?.id).toBe(ANCLA);
  });

  it("si la fila no está, no pasa nada ni se ofrece «Volver»", async () => {
    window.history.replaceState(null, "", `#${ANCLA}`);
    await render(<LlegadaAlMovimiento />);
    expect(page.getByRole("button").elements()).toEqual([]);
  });
});
