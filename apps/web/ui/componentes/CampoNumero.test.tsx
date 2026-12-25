import { useState } from "react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { REGLA_DE_MONTO_FIJO_DE_TARIFA } from "../../../../src/capacidades/experiencia/reglas-de-tarifa";
import { violacionesDeAccesibilidad } from "../pruebas/ayudas";
import { CampoNumero } from "./CampoNumero";

/** El signo «-» del campo numérico (DEC-RES-077, reglas de tarifa). Previene: un descuento guardado como recargo y un «-» donde el dato no lo admite. */
function Probado({ conSigno }: { conSigno: boolean }) {
  const [valor, setValor] = useState("");
  return (
    <>
      <CampoNumero
        dato="valor-de-la-regla"
        etiqueta="Valor"
        valor={valor}
        alCambiar={setValor}
        regla={{ ...REGLA_DE_MONTO_FIJO_DE_TARIFA, conSigno }}
      />
      <output data-testid="valor">{valor}</output>
    </>
  );
}

const campo = () => page.getByLabelText("Valor");

describe("CampoNumero con signo", () => {
  it("con la opción: se escribe «-1000», se ve con miles y viaja como texto negativo", async () => {
    const { container } = await render(<Probado conSigno />);
    await userEvent.type(campo(), "-1000");
    await expect.element(campo()).toHaveValue("-1.000");
    await expect.element(page.getByTestId("valor")).toHaveTextContent("-1000.00");
    await expect.element(campo()).toHaveAttribute("inputmode", "text");
    expect(await violacionesDeAccesibilidad(container)).toEqual([]);
  });

  it("sin la opción: el «-» no entra y el teclado sigue siendo el numérico", async () => {
    await render(<Probado conSigno={false} />);
    await userEvent.type(campo(), "-5");
    await expect.element(campo()).toHaveValue("5");
    await expect.element(page.getByTestId("valor")).toHaveTextContent("5.00");
    await expect.element(campo()).toHaveAttribute("inputmode", "decimal");
  });

  it("un «-» solo no manda nada y al salir el campo queda vacío", async () => {
    await render(<Probado conSigno />);
    await userEvent.type(campo(), "-");
    await expect.element(campo()).toHaveValue("-");
    await expect.element(page.getByTestId("valor")).toHaveTextContent("");
    await userEvent.tab();
    await expect.element(campo()).toHaveValue("");
  });
});
