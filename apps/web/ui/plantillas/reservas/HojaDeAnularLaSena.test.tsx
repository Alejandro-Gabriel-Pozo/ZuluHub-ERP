import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import "../../tokens.css";
import { HojaDeAnularLaSena } from "./HojaDeAnularLaSena.cliente";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));

/**
 * «Anular» una seña cuando deja de poder anularse con la hoja abierta (otra persona devolvió parte o cerró la caja, o se perdió el permiso): en los tres casos la relectura deja de ofrecerla.
 * Previene: que la hoja se cierre sola tras el rechazo y quien tocó crea que se anuló.
 */
const TEXTOS = {
  anular: "Anular",
  soloSi: "Anular es solo si el dinero nunca entró o se registró mal.",
  motivo: "Motivo",
  cancelar: "Cancelar",
  cerrar: "Cerrar",
  sinConexion: "Sin conexión",
};
const rechazo = () =>
  Promise.resolve({
    estado: "ERROR" as const,
    error: {
      codigo: "COMPRAS_ACCION_NO_PERMITIDA",
      clave: "compras.error.sin_permiso",
      presentacion: "AVISO",
    } as never,
  });
const hoja = (ofrecida: boolean) => (
  <HojaDeAnularLaSena
    accion={rechazo}
    textos={TEXTOS}
    detalle="26/12 · $ 150,00"
    ofrecida={ofrecida}
  />
);

describe("la hoja de anular una seña", () => {
  it("con el rechazo sigue abierta aunque ya no se ofrezca, y al cerrarla no queda botón", async () => {
    const vista = await render(hoja(true));
    await userEvent.click(page.getByRole("button", { name: "Anular" }));
    await userEvent.fill(page.getByRole("textbox", { name: "Motivo" }), "Mal cargada");
    await userEvent.click(page.getByRole("button", { name: "Anular" }).last());
    await vista.rerender(hoja(false));
    await expect.element(page.getByRole("dialog")).toBeVisible();
    await expect
      .element(page.getByRole("dialog").getByText(texto({}, "compras.error.sin_permiso")))
      .toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Cancelar" }));
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    expect(page.getByRole("button", { name: "Anular" }).elements()).toHaveLength(0);
  });

  it("sin ofrecerse no hay botón ni hoja", async () => {
    await render(hoja(false));
    expect(page.getByRole("button", { name: "Anular" }).elements()).toHaveLength(0);
    expect(page.getByRole("dialog").elements()).toHaveLength(0);
  });
});
