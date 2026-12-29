import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { MesaConPlatosSinEnviar, platosSinEnviar } from "./MesaConPlatosSinEnviar";
import type { MesaArmada } from "./modelo-de-la-mesa";

/** La mesa con platos sin enviar, entrando al cobro (DEC-VEN-172). Previene: decir «no está permitida» sin salida, o nombrar platos de otra cuenta. */
const grupo = (platos: readonly (readonly [string, "AHORA" | "DESPUES" | null])[]) => [
  { platos: platos.map(([nombre, salida]) => ({ nombre, salida })) },
];
const mesa = (datos: unknown) => datos as MesaArmada;

describe("platos sin enviar", () => {
  it("de la mesa de una cuenta: los que no se enviaron, ahora o después", () => {
    const una = mesa({
      modo: "CON_CUENTA",
      cuentasHijas: [],
      grupos: grupo([
        ["Milanesa", "AHORA"],
        ["Flan", "DESPUES"],
        ["Agua", null],
      ]),
    });
    expect(platosSinEnviar(una, undefined)).toEqual(["Milanesa", "Flan"]);
    expect(platosSinEnviar(una, "otra")).toEqual([]);
  });

  it("de una dividida: solo los de la cuenta pedida, sin cobrar", () => {
    const dividida = mesa({
      modo: "SOLO_LECTURA",
      grupos: [],
      cuentasHijas: [
        { cuentaId: "c1", cobrada: false, grupos: grupo([["Milanesa", "AHORA"]]) },
        { cuentaId: "c2", cobrada: false, grupos: grupo([["Flan", "AHORA"]]) },
        { cuentaId: "c3", cobrada: true, grupos: grupo([["Café", "AHORA"]]) },
      ],
    });
    expect(platosSinEnviar(dividida, "c2")).toEqual(["Flan"]);
    expect(platosSinEnviar(dividida, "c3")).toEqual([]);
    expect(platosSinEnviar(dividida, undefined)).toEqual([]);
  });

  it("dice los platos y «Volver a la mesa» lleva a la mesa; es accesible", async () => {
    await render(<MesaConPlatosSinEnviar mesaId="m1" platos={["2 × Milanesa", "Flan"]} />);
    await expect
      .element(
        page.getByText(
          "Esta mesa tiene platos sin enviar o en espera: 2 × Milanesa, Flan. Envialos o sacalos antes de cobrar.",
        ),
      )
      .toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Volver a la mesa" }))
      .toHaveAttribute("href", "/salon/cuenta/m1");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});
