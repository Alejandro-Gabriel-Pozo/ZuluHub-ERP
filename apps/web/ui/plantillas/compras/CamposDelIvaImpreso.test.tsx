import { useState } from "react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { CamposDelIvaImpreso } from "./CamposDelIvaImpreso.cliente";
import {
  alicuotasConIva,
  IVA_IMPRESO_VACIO,
  ivaImpresoParaElServidor,
} from "./modelo-de-iva-impreso";

const TEXTOS = { ivaImpreso: { "21": "IVA 21 % según la factura" }, motivo: "Motivo" };

function Pantalla() {
  const [valor, setValor] = useState(IVA_IMPRESO_VACIO);
  return (
    <>
      <CamposDelIvaImpreso alicuotas={["21"]} valor={valor} alCambiar={setValor} textos={TEXTOS} />
      <output>{JSON.stringify(ivaImpresoParaElServidor(valor, ["21"]))}</output>
    </>
  );
}

describe("IVA según la factura (A-68)", () => {
  it("vacío no sale nada ni pide motivo; con un importe aparece el motivo y sale como texto decimal", async () => {
    await render(<Pantalla />);
    await expect.element(page.getByRole("status")).toHaveTextContent("{}");
    await expect.element(page.getByRole("textbox", { name: "Motivo" })).not.toBeInTheDocument();
    await userEvent.fill(
      page.getByRole("textbox", { name: "IVA 21 % según la factura" }),
      "210,50",
    );
    await userEvent.fill(page.getByRole("textbox", { name: "Motivo" }), "Así está el papel");
    await expect
      .element(page.getByRole("status"))
      .toHaveTextContent(
        '{"ivaImpreso":{"importes":[{"alicuota":"21","importe":"210.50"}],"motivo":"Así está el papel"}}',
      );
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("solo las alícuotas con IVA de las líneas, sin repetir; lo de otra alícuota no viaja", () => {
    expect(alicuotasConIva(["21", "0", null, "EXENTO", "10.5", "21"])).toEqual(["10.5", "21"]);
    expect(ivaImpresoParaElServidor({ importes: { "27": "1" }, motivo: "" }, ["21"])).toEqual({});
  });

  it("con el IVA escrito en cero no pide motivo ni lo manda", async () => {
    await render(<Pantalla />);
    await userEvent.fill(page.getByRole("textbox", { name: "IVA 21 % según la factura" }), "0");
    await expect.element(page.getByRole("textbox", { name: "Motivo" })).not.toBeInTheDocument();
    expect(
      ivaImpresoParaElServidor({ importes: { "21": "0.00" }, motivo: "quedó de antes" }, ["21"]),
    ).toEqual({ ivaImpreso: { importes: [{ alicuota: "21", importe: "0.00" }], motivo: null } });
  });
});
