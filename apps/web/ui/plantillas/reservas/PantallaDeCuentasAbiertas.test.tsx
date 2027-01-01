import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import type { CuentasAbiertas } from "../../../../../src/capacidades/experiencia/vista-de-cuentas-abiertas";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import "../../tokens.css";
import { armarLasCuentasAbiertas, cursorDeLaDireccion } from "./modelo-de-cuentas-abiertas";
import { PantallaDeCuentasAbiertas } from "./PantallaDeCuentasAbiertas";

/** «Cuentas abiertas» en Chromium real: cada cuenta con sus motivos y el paso a «Ver cuenta»; sin verse cortada en celular ni con letra grande; pasa axe. */
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const cuenta = (motivos: CuentasAbiertas["cuentas"][number]["motivos"]) => ({
  estadiaId: "e1",
  reservaId: "r1",
  habitacion: "101",
  titular: "reservas.fernandezetcheverrymariadelosangeles@ejemplo.com.ar",
  entrada: "2026-12-12",
  salida: "2026-12-15",
  motivos,
});
const CON_TODO: CuentasAbiertas = {
  cuentas: [
    cuenta([
      { tipo: "FALTA_COBRAR", importe: "999999999.99" },
      {
        tipo: "A_CUENTA",
        cliente: "Agencia de Viajes del Litoral Sociedad Anónima",
        numero: "0001-00000123",
        importe: "3000.00",
        comprobanteId: "f1",
      },
      { tipo: "SIN_PRECIO", noches: 2 },
    ]),
  ],
  siguiente: { entrada: "2026-12-12", estadiaId: "e1" },
};

describe("«Cuentas abiertas»", () => {
  it("con motivos, «Ver factura», «Ver cuenta» y «Siguiente»: a 360 y 390 px y con letra de 28 y 34 px no se corre de costado y pasa axe", async () => {
    try {
      for (const [ancho, letra] of [
        [390, ""],
        [360, ""],
        [390, "28px"],
        [390, "34px"],
        [1280, ""],
      ] as const) {
        await page.viewport(ancho, 844);
        document.documentElement.style.fontSize = letra;
        const { unmount } = await render(
          <PantallaDeCuentasAbiertas cuentas={armarLasCuentasAbiertas(CON_TODO, true)} />,
        );
        const verCuenta = page.getByRole("link", { name: "Ver cuenta 101" }).element();
        expect(verCuenta.getAttribute("href")).toBe("/reservas/cuenta?estadia=e1&reserva=r1");
        const factura = page.getByRole("link", { name: "Ver factura" }).element();
        expect(factura.getAttribute("href")).toBe("/facturacion/comprobantes/f1");
        expect(factura.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
        expect(
          page.getByRole("link", { name: "Página siguiente" }).element().getAttribute("href"),
        ).toBe("/reservas/cuentas-abiertas?despuesEntrada=2026-12-12&despuesEstadia=e1");
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
        expect(await violacionesDeAccesibilidad()).toEqual([]);
        await unmount();
      }
    } finally {
      document.documentElement.style.fontSize = "";
      await page.viewport(390, 844);
    }
  });

  it("sin ver cuentas corrientes: lo del huésped (aunque sea cero) y «El resto está a cuenta», sin enlace a la factura", async () => {
    await render(
      <PantallaDeCuentasAbiertas
        cuentas={armarLasCuentasAbiertas(
          {
            cuentas: [cuenta([{ tipo: "RESTO_A_CUENTA" }])],
            siguiente: null,
          },
          true,
        )}
      />,
    );
    await expect
      .element(page.getByRole("row", { name: /Falta cobrar \$\s0,00 El resto está a cuenta/ }))
      .toBeVisible();
    expect(document.querySelectorAll("a")).toHaveLength(1);
  });

  it("vacía solo si no queda nada por mirar: con página siguiente no lo afirma", async () => {
    const { unmount } = await render(
      <PantallaDeCuentasAbiertas
        cuentas={armarLasCuentasAbiertas({ cuentas: [], siguiente: null }, true)}
      />,
    );
    await expect
      .element(page.getByText("No hay cuentas abiertas de estadías que ya salieron."))
      .toBeVisible();
    await unmount();
    await render(
      <PantallaDeCuentasAbiertas
        cuentas={armarLasCuentasAbiertas({ cuentas: [], siguiente: CON_TODO.siguiente }, true)}
      />,
    );
    await expect.element(page.getByRole("link", { name: "Página siguiente" })).toBeVisible();
    expect(document.body.textContent).not.toContain(
      "No hay cuentas abiertas de estadías que ya salieron.",
    );
    await expect.element(page.getByText("Quedan estadías más viejas por revisar.")).toBeVisible();
    expect(document.querySelector("table")).toBeNull();
    expect(cursorDeLaDireccion({ despuesEntrada: "2026-12-12" })).toBeUndefined();
  });

  it("una página que no es la primera y no trae nada dice que no quedan MÁS, no que no hay", async () => {
    await render(
      <PantallaDeCuentasAbiertas
        cuentas={armarLasCuentasAbiertas({ cuentas: [], siguiente: null }, false)}
      />,
    );
    await expect.element(page.getByText("No quedan más cuentas abiertas.")).toBeVisible();
    expect(document.body.textContent).not.toContain("No hay cuentas abiertas");
  });
});
