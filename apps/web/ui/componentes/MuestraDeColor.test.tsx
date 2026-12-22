import { useState } from "react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../pruebas/ayudas";
import { MuestraDeColor } from "./MuestraDeColor";

function Muestra({ deshabilitado = false }: Readonly<{ deshabilitado?: boolean }>) {
  const [valor, setValor] = useState("#000000");
  return (
    <>
      <MuestraDeColor
        dato="color-de-la-carta"
        etiqueta="Color principal"
        valor={valor}
        deshabilitado={deshabilitado}
        alCambiar={setValor}
      />
      <output>{valor}</output>
    </>
  );
}

describe("MuestraDeColor", () => {
  it("entrega el color elegido y no tiene violaciones de accesibilidad", async () => {
    const pantalla = await render(<Muestra />);
    await page.getByLabelText("Color principal").fill("#1f4e79");
    await expect.element(pantalla.getByText("#1f4e79")).toBeVisible();
    expect(await violacionesDeAccesibilidad(pantalla.container)).toEqual([]);
  });

  it("deshabilitado no se puede tocar", async () => {
    await render(<Muestra deshabilitado />);
    await expect.element(page.getByLabelText("Color principal")).toBeDisabled();
  });
});
