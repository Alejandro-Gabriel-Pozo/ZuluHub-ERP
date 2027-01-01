import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { legibleYTocable } from "../../pruebas/legible-y-tocable";
import { BloqueDeCobertura } from "./BloqueDeCobertura";
import { armarLaCobertura } from "./modelo-de-cobertura";

/** El bloque «con qué se cubrió» del detalle de una factura a cuenta, en Chromium y en tamaños de celular. */
const pesos = (monto: string) => ({ moneda: "ARS", monto });
type Movimiento = NonNullable<
  Parameters<typeof armarLaCobertura>[0]["detalle"]
>["movimientos"][number];

const movimiento = (asientoId: string, importe: string, vigente: boolean): Movimiento => ({
  asientoId,
  tipo: "COBRANZA",
  fecha: "2026-12-31",
  importe: pesos(importe),
  vigente,
  medios: ["TRANSFERENCIA"],
  nota: null,
});

const CON_DETALLE = armarLaCobertura(
  {
    falta: pesos("999999.00"),
    detalle: {
      clienteId: "c",
      cargado: pesos("1999998.00"),
      movimientos: [movimiento("a", "999999.00", true), movimiento("b", "500000.00", false)],
    },
  },
  "f",
);

afterEach(async () => {
  document.documentElement.style.fontSize = "";
  await page.viewport(390, 844);
});

describe("BloqueDeCobertura", () => {
  it.each([
    [390, "16px"],
    [360, "16px"],
    [360, "28px"],
  ])(
    "a %i px con letra de %s: accesible, sin desborde, y cada cobro es un enlace a su fila en la cuenta",
    async (ancho, letra) => {
      await page.viewport(ancho, 1600);
      document.documentElement.style.fontSize = letra;
      await render(<BloqueDeCobertura cobertura={CON_DETALLE} />);
      await expect.element(page.getByText("Falta cobrar")).toBeVisible();
      await expect.element(page.getByText("A cuenta corriente")).toBeVisible();
      const enlaces = page.getByRole("link").elements();
      expect(enlaces.map((e) => e.getAttribute("href"))).toEqual([
        "/caja/cuenta-corriente/c?factura=f#mov-a",
        "/caja/cuenta-corriente/c?factura=f#mov-b",
      ]);
      expect(enlaces[1]?.textContent).toContain("Anulado");
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      legibleYTocable();
    },
  );

  it("sin permiso de ver la cuenta: solo lo que falta, sin lista ni enlaces", async () => {
    await render(
      <BloqueDeCobertura
        cobertura={armarLaCobertura({ falta: pesos("100.00"), detalle: null }, "f")}
      />,
    );
    await expect.element(page.getByText("Falta cobrar")).toBeVisible();
    expect(page.getByRole("link").elements()).toEqual([]);
  });

  it("sin nada por cobrar dice «Saldada», y sin cobros lo dice", async () => {
    await render(
      <BloqueDeCobertura
        cobertura={armarLaCobertura({ falta: pesos("0.00"), detalle: null }, "f")}
      />,
    );
    await expect.element(page.getByText("Saldada")).toBeVisible();
    await render(
      <BloqueDeCobertura
        cobertura={armarLaCobertura(
          {
            falta: pesos("100.00"),
            detalle: { clienteId: "c", cargado: pesos("100.00"), movimientos: [] },
          },
          "f",
        )}
      />,
    );
    await expect.element(page.getByText("Todavía no se cobró nada de esta factura.")).toBeVisible();
  });
});
