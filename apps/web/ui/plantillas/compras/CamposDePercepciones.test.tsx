import { useState } from "react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { CamposDePercepciones } from "./CamposDePercepciones.cliente";
import {
  PERCEPCIONES_VACIAS,
  percepcionesParaElServidor,
  type PercepcionesEscritas,
} from "./modelo-de-percepciones";
import { textosDeNuevaCompra } from "./nueva/textos-de-nueva-compra";

/**
 * Los seis campos de las percepciones (PERCEP-1, DEC-COM-090) en Chromium: en blanco y en el orden fijo, la descripción de «otro tributo» se marca sin texto cuando falta, el foco no se pierde al tipear
 * y lo que sale al servidor es la lista por tipo.
 */

let ultimo: PercepcionesEscritas = PERCEPCIONES_VACIAS;

function Controlado() {
  const [valor, setValor] = useState<PercepcionesEscritas>(PERCEPCIONES_VACIAS);
  return (
    <CamposDePercepciones
      valor={valor}
      alCambiar={(nuevo) => {
        ultimo = nuevo;
        setValor(nuevo);
      }}
      textos={textosDeNuevaCompra()}
    />
  );
}

describe("CamposDePercepciones", () => {
  it("muestra el título y los seis campos de importe y la descripción, en blanco y en el orden fijo", async () => {
    await render(<Controlado />);
    const t = textosDeNuevaCompra();
    await expect.element(page.getByRole("group", { name: t.percepciones })).toBeVisible();
    const etiquetas = [
      t.percepcionIva,
      t.percepcionOtrosNacionales,
      t.percepcionIngresosBrutos,
      t.percepcionMunicipal,
      t.impuestoInterno,
      t.otroTributo,
      t.otroTributoDescripcion,
    ];
    const campos = etiquetas.map((e) => page.getByRole("textbox", { name: e, exact: true }));
    for (const c of campos) await expect.element(c).toHaveValue("");
    const todos = [...document.querySelectorAll("fieldset input")];
    expect(todos.map((i) => i.getAttribute("id"))).toEqual(
      campos.map((c) => c.element().getAttribute("id")),
    );
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("el foco no se pierde al tipear varias teclas seguidas", async () => {
    await render(<Controlado />);
    const campo = page.getByRole("textbox", {
      name: textosDeNuevaCompra().percepcionIva,
      exact: true,
    });
    await userEvent.click(campo);
    await userEvent.keyboard("1500");
    expect(document.activeElement).toBe(campo.element());
    await expect.element(campo).toHaveValue("1.500");
    expect(percepcionesParaElServidor(ultimo)).toEqual([
      { tipo: "PERCEPCION_IVA", importe: "1500.00" },
    ]);
  });

  it("«otro tributo» con importe y sin descripción deja la descripción marcada, sin ningún texto nuevo; con descripción, se desmarca", async () => {
    await render(<Controlado />);
    const t = textosDeNuevaCompra();
    const descripcion = page.getByRole("textbox", { name: t.otroTributoDescripcion, exact: true });
    await expect.element(descripcion).not.toHaveAttribute("aria-invalid");
    await userEvent.type(page.getByRole("textbox", { name: t.otroTributo, exact: true }), "10");
    await expect.element(descripcion).toHaveAttribute("aria-invalid", "true");
    expect(document.querySelector("fieldset p")).toBeNull();
    await userEvent.type(descripcion, "Tasa vial");
    await expect.element(descripcion).not.toHaveAttribute("aria-invalid");
    expect(percepcionesParaElServidor(ultimo)).toEqual([
      { tipo: "OTRO_TRIBUTO", importe: "10.00", descripcion: "Tasa vial" },
    ]);
  });

  it("la descripción no pasa de 80 caracteres", async () => {
    await render(<Controlado />);
    const descripcion = page.getByRole("textbox", {
      name: textosDeNuevaCompra().otroTributoDescripcion,
      exact: true,
    });
    await userEvent.type(descripcion, "a".repeat(100));
    expect((descripcion.element() as HTMLInputElement).value).toHaveLength(80);
  });
});
