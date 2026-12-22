import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../../pruebas/ayudas";
import { FormularioDelDestinatario } from "./FormularioDelDestinatario.cliente";
import { textosDelDestinatario } from "./textos-del-destinatario";

const textos = textosDelDestinatario();
const guardar = () => page.getByRole("button", { name: "Guardar" });

describe("«Elegir a quién se piden los pagos»: el formulario", () => {
  it("sin dirección configurada el campo está vacío y «Guardar» apagado; con algo escrito se enciende", async () => {
    await render(
      <FormularioDelDestinatario
        direccion=""
        textos={textos}
        accion={() => Promise.resolve({ error: null })}
      />,
    );
    await expect.element(page.getByLabelText("Email")).toHaveValue("");
    await expect.element(guardar()).toBeDisabled();
    await userEvent.fill(page.getByLabelText("Email"), "pagos@hotel.test");
    await expect.element(guardar()).toBeEnabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("muestra la vigente y envía la dirección escrita una sola vez aunque se toque dos veces", async () => {
    const accion = vi.fn(() => new Promise<{ error: null }>(() => undefined));
    await render(
      <FormularioDelDestinatario direccion="a@hotel.test" textos={textos} accion={accion} />,
    );
    await expect.element(page.getByLabelText("Email")).toHaveValue("a@hotel.test");
    await guardar().dblClick();
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
  });
});
