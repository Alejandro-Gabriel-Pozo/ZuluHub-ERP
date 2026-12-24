import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../../pruebas/ayudas";
import {
  FormularioDeTolerancias,
  type ResultadoDeGuardar,
} from "./FormularioDeTolerancias.cliente";
import { textosDeTolerancias } from "./textos-de-tolerancias";

/** Las tolerancias en Chromium: se ve lo que rige sin ceros de más, viaja como TEXTO decimal con la versión vista, y un doble toque es UN envío. */
describe("el formulario de tolerancias", () => {
  it("manda la versión y los cuatro valores como texto; doble toque es un envío", async () => {
    const enviados: Record<string, string>[] = [];
    const accion = vi.fn((_previo: ResultadoDeGuardar, datos: FormData) => {
      enviados.push(Object.fromEntries(datos.entries()) as Record<string, string>);
      return new Promise<ResultadoDeGuardar>(() => undefined);
    });
    await render(
      <FormularioDeTolerancias
        accion={accion}
        inicial={{ version: 3, cantidad: "0.5000", precio: "", importe: "", recepcion: "10.0000" }}
        textos={textosDeTolerancias()}
      />,
    );
    await expect.element(page.getByLabelText("Cantidad de más (%)")).toHaveValue("0,5");
    await expect.element(page.getByLabelText("Recepción de más (%)")).toHaveValue("10");
    await userEvent.type(page.getByLabelText("Importe máximo"), "1234,5");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.dblClick(page.getByRole("button", { name: "Guardar" }));
    expect(accion).toHaveBeenCalledTimes(1);
    expect(enviados[0]).toEqual({
      version: "3",
      cantidad: "0.5",
      precio: "",
      importe: "1234.50",
      recepcion: "10",
    });
  });
});
