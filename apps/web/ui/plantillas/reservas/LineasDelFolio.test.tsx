import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import "../../tokens.css";
import { LineasDelFolio } from "./LineasDelFolio";
import { lineasEnLugarDelSaldo, saldoDelFolio } from "./modelo-del-folio";

/** Los motivos del folio abierto (DEC-RES-190). Previene: cobrarle al huésped lo que paga la empresa, o mostrar la empresa a quien no ve cuentas corrientes. */
const FACTURA = {
  tipo: "A_CUENTA",
  cliente: "Agencia de Viajes del Sur Sociedad de Responsabilidad Limitada",
  numero: "0001-00000123",
  importe: "98765432.10",
  comprobanteId: "c1",
} as const;

describe("el saldo de la cuenta sale del folio", () => {
  it.each([
    ["la empresa pagó todo y el huésped está al día", [], "0.00"],
    ["el huésped debe", [{ tipo: "FALTA_COBRAR", importe: "2000.00" }], "2000.00"],
    ["tiene plata a favor", [{ tipo: "A_FAVOR", importe: "500.00" }], "-500.00"],
    ["solo hay noches sin precio", [{ tipo: "SIN_PRECIO", noches: 1 }], "0.00"],
  ] as const)("%s", (_, lineas, saldo) => {
    expect(saldoDelFolio({ cerrado: false, lineas })).toBe(saldo);
  });
});

describe("las líneas del folio en lugar del saldo", () => {
  it("sin nada a cuenta, queda el saldo de siempre", () => {
    expect(lineasEnLugarDelSaldo({ cerrado: true, lineas: [] })).toBeNull();
    expect(
      lineasEnLugarDelSaldo({
        cerrado: false,
        lineas: [{ tipo: "FALTA_COBRAR", importe: "100.00" }],
      }),
    ).toBeNull();
  });

  it("con algo a cuenta dice lo del huésped aparte, aunque sea cero, y enlaza la factura", async () => {
    const lineas = lineasEnLugarDelSaldo({ cerrado: false, lineas: [FACTURA] });
    await render(<LineasDelFolio lineas={lineas ?? []} />);
    await expect.element(page.getByText("Falta cobrar")).toBeVisible();
    await expect.element(page.getByText("$ 0,00")).toBeVisible();
    await expect.element(page.getByText(/factura 0001-00000123: pendiente/)).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Ver factura" }))
      .toHaveAttribute("href", "/facturacion/comprobantes/c1");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin ver cuentas corrientes dice solo que el resto está a cuenta", async () => {
    const lineas = lineasEnLugarDelSaldo({
      cerrado: false,
      lineas: [{ tipo: "FALTA_COBRAR", importe: "250.00" }, { tipo: "RESTO_A_CUENTA" }],
    });
    await render(<LineasDelFolio lineas={lineas ?? []} />);
    await expect.element(page.getByText("El resto está a cuenta")).toBeVisible();
    await expect.element(page.getByRole("link")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain("Facturado");
  });

  it.each([
    [390, 16],
    [360, 28],
  ])("a %i px con letra de %i no se sale de la pantalla", async (ancho, letra) => {
    await page.viewport(ancho, 740);
    document.documentElement.style.fontSize = `${String(letra)}px`;
    try {
      const lineas = lineasEnLugarDelSaldo({ cerrado: false, lineas: [FACTURA] });
      await render(<LineasDelFolio lineas={lineas ?? []} />);
      await expect.element(page.getByRole("link", { name: "Ver factura" })).toBeVisible();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
      expect(
        page.getByRole("link").element().getBoundingClientRect().height,
      ).toBeGreaterThanOrEqual(44);
    } finally {
      document.documentElement.style.fontSize = "";
    }
  });
});
