import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { CuentasDeLaMesaDividida } from "./CuentasDeLaMesaDividida.cliente";
import type { CuentaHijaArmada } from "./modelo-de-dividir";
import { textosDeDividir } from "./textos-de-dividir";

/** Las cuentas de una mesa dividida en Chromium (SAL-E2, S9): estado de cada una, «Cobrar» solo en la lista para cobrar y a quien puede, y axe. */
const ARS = (monto: string) => ({ moneda: "ARS", monto });
const hija = (n: number, extra: Partial<CuentaHijaArmada> = {}): CuentaHijaArmada => ({
  cuentaId: `c${String(n)}`,
  titulo: `Cuenta ${String(n)}`,
  importe: "$ 100,00",
  totalACobrar: ARS("100.00"),
  cobrada: false,
  cobrable: true,
  platos: [],
  grupos: [],
  hayParaEnviar: false,
  hayEnEspera: false,
  ...extra,
});
const cuentas = [
  hija(1, { cobrada: true, cobrable: false }),
  hija(2, {
    platos: [
      { id: "l1", nombre: "2 × Hamburguesa", nota: "", importe: "$ 60,00" },
      { id: "l2", nombre: "1 × Cerveza", nota: "Compartido", importe: null },
    ],
  }),
  hija(3, { cobrable: false }),
];

const SIN_ENVIAR = "Hay productos sin enviar. Envialos o sacalos para poder cobrar.";

const montar = (
  puedeCobrar = true,
  ocupado = false,
  de: readonly CuentaHijaArmada[] = cuentas,
  elegida: string | null = null,
) => {
  const alCobrar = vi.fn();
  return {
    alCobrar,
    vista: (
      <CuentasDeLaMesaDividida
        cuentas={de}
        enviarAntesDeCobrar={SIN_ENVIAR}
        pedirAntesDeCobrar="Hay platos en espera. Pedí que salgan o sacalos para poder cobrar."
        elegida={elegida}
        textos={textosDeDividir()}
        puedeCobrar={puedeCobrar}
        ocupado={ocupado}
        alCobrar={alCobrar}
        imprimir={(c) => <button type="button">{`Imprimir ${c.titulo}`}</button>}
      />
    ),
  };
};

describe("CuentasDeLaMesaDividida", () => {
  it("cada cuenta dice «Cobrada» o «Pendiente» y «Cobrar» está solo en la lista para cobrar; axe", async () => {
    const m = montar();
    await render(m.vista);
    await expect.element(page.getByText("Cuenta 1 · $ 100,00 · Cobrada")).toBeVisible();
    await expect.element(page.getByText("Cuenta 2 · $ 100,00 · Pendiente")).toBeVisible();
    await expect.element(page.getByText("Cuenta 3 · $ 100,00 · Pendiente")).toBeVisible();
    expect(page.getByRole("button", { name: "Cobrar" }).elements()).toHaveLength(1);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("«Imprimir cuenta» va en cada cuenta sin cobrar que tiene platos, no en una cobrada", async () => {
    await render(montar().vista);
    await expect.element(page.getByRole("button", { name: "Imprimir Cuenta 2" })).toBeVisible();
    expect(page.getByRole("button", { name: "Imprimir Cuenta 1" }).elements()).toHaveLength(0);
  });

  it("cada cuenta muestra lo que lleva (H11): cantidad, plato, importe y su nota; una sin platos no muestra lista", async () => {
    const m = montar();
    await render(m.vista);
    await expect.element(page.getByText("2 × Hamburguesa · $ 60,00")).toBeVisible();
    await expect.element(page.getByText("1 × Cerveza")).toBeVisible();
    await expect.element(page.getByText("Compartido")).toBeVisible();
    expect(page.getByRole("list").elements()).toHaveLength(2);
  });

  it("«Cobrar» lleva a cobrar ESA cuenta", async () => {
    const m = montar();
    await render(m.vista);
    await userEvent.click(page.getByRole("button", { name: "Cobrar" }));
    expect(m.alCobrar).toHaveBeenCalledTimes(1);
    expect(m.alCobrar).toHaveBeenCalledWith(expect.objectContaining({ cuentaId: "c2" }));
  });

  it("sin permiso no hay «Cobrar»; con una acción en vuelo queda apagado", async () => {
    const sin = montar(false);
    await render(sin.vista);
    expect(page.getByRole("button", { name: "Cobrar" }).elements()).toHaveLength(0);
  });

  it("con una acción en vuelo «Cobrar» no se puede tocar", async () => {
    const m = montar(true, true);
    await render(m.vista);
    await expect.element(page.getByRole("button", { name: "Cobrar" })).toBeDisabled();
  });

  it("«Cobrar» apagado dice qué hacer: enviar (DEC-SAL-017) o pedir los que esperan (DEC-SAL-020); la cobrada no ofrece nada", async () => {
    const m = montar(true, false, [
      hija(1, { cobrada: true, cobrable: false, hayParaEnviar: true }),
      hija(2, { cobrable: false, hayParaEnviar: true }),
      hija(3, { cobrable: false, hayEnEspera: true }),
    ]);
    await render(m.vista);
    const botones = page.getByRole("button", { name: "Cobrar" });
    expect(botones.elements()).toHaveLength(2);
    await expect.element(botones.nth(0)).toBeDisabled();
    await expect.element(botones.nth(0)).toHaveAccessibleDescription(SIN_ENVIAR);
    await expect.element(botones.nth(1)).toBeDisabled();
    await expect
      .element(botones.nth(1))
      .toHaveAccessibleDescription(
        "Hay platos en espera. Pedí que salgan o sacalos para poder cobrar.",
      );
    expect(page.getByText(SIN_ENVIAR).elements()).toHaveLength(1);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("el título de la cuenta queda arriba, a la altura de «Cobrar», aunque el motivo ocupe varios renglones", async () => {
    const m = montar(true, false, [hija(2, { cobrable: false, hayParaEnviar: true })]);
    await render(m.vista);
    const titulo = page.getByText("Cuenta 2 · $ 100,00 · Pendiente").element();
    const boton = page.getByRole("button", { name: "Cobrar" }).element();
    const arriba = (e: Element) => e.getBoundingClientRect().top;
    expect(Math.abs(arriba(titulo) - arriba(boton))).toBeLessThan(1);
  });

  it("la cuenta que se está operando no repite sus platos en la lista", async () => {
    const m = montar(true, false, cuentas, "c2");
    await render(m.vista);
    expect(page.getByText("2 × Hamburguesa · $ 60,00").elements()).toHaveLength(0);
  });
});
