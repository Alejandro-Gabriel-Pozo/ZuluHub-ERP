import { useState } from "react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { CamposEnDolares } from "./CamposEnDolares.cliente";
import { EN_DOLARES_VACIO, faltaUnoDeLosDos } from "./modelo-en-dolares";

function Pantalla() {
  const [valor, setValor] = useState(EN_DOLARES_VACIO);
  return (
    <>
      <CamposEnDolares
        valor={valor}
        alCambiar={setValor}
        textos={{
          totalEnDolares: "Total en dólares",
          cotizacion: "Cotización",
          faltaCompletar: "Falta completar",
        }}
      />
      <output>{`${valor.totalOriginal}|${valor.cotizacion}|${String(faltaUnoDeLosDos(valor))}`}</output>
    </>
  );
}

describe("Factura en dólares (DEC-COM-274)", () => {
  it("la cotización admite 6 decimales, el total 2, y con uno solo o en cero no se puede enviar", async () => {
    await render(<Pantalla />);
    const total = page.getByRole("textbox", { name: "Total en dólares" });
    const cotizacion = page.getByRole("textbox", { name: "Cotización" });
    await userEvent.fill(cotizacion, "1475,123456");
    await expect.element(page.getByRole("status")).toHaveTextContent("|1475.123456|true");
    // Se marca el campo que falta, no el que ya está (DEC-PAN-138).
    await expect.element(total).toHaveAttribute("aria-invalid", "true");
    await expect.element(cotizacion).not.toHaveAttribute("aria-invalid", "true");
    await userEvent.fill(total, "10,125");
    await expect.element(page.getByRole("status")).not.toHaveTextContent("10.125");
    await userEvent.fill(total, "0");
    await expect.element(page.getByRole("status")).toHaveTextContent("0.00|1475.123456|true");
    await userEvent.fill(total, "10,12");
    await expect.element(page.getByRole("status")).toHaveTextContent("10.12|1475.123456|false");
    await expect.element(total).not.toHaveAttribute("aria-invalid", "true");
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });
});
