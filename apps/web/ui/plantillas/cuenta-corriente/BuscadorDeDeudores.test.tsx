import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { BuscadorDeDeudores } from "./BuscadorDeDeudores.cliente";
import { textosDeCobrarDeuda } from "./textos-de-cobrar-deuda";

/** «Buscar cliente» de «Cobrar deuda» (DEC-CCL-035) en Chromium: «Buscar» apagado y el porqué a la vista hasta las tres letras o números. */
const AYUDA = "Escribí al menos 3 letras o números.";

describe("BuscadorDeDeudores", () => {
  it("con menos de tres letras o números «Buscar» está apagado y dice por qué; con tres se prende", async () => {
    await render(
      <BuscadorDeDeudores
        textos={textosDeCobrarDeuda()}
        consulta=""
        clientes={null}
        largoMaximo={200}
      />,
    );
    const campo = page.getByRole("searchbox", { name: "Buscar cliente" });
    const boton = page.getByRole("button", { name: "Buscar", exact: true });
    await expect.element(boton).toBeDisabled();
    await expect.element(page.getByText(AYUDA)).toBeVisible();
    await userEvent.fill(campo, "1.2");
    await expect.element(boton).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.fill(campo, "Paz");
    await expect.element(boton).toBeEnabled();
    expect(page.getByText(AYUDA).elements()).toEqual([]);
  });
});
