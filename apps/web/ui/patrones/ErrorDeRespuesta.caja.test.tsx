import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { ErrorDeRespuesta } from "./ErrorDeRespuesta";

/** Anular efectivo de una caja cerrada: el motivo y el enlace a Caja; cualquier otro error no lleva enlace. */
describe("el error de anular con la caja cerrada", () => {
  it("explica cómo se corrige y lleva a Caja", async () => {
    await render(
      <ErrorDeRespuesta
        error={{
          codigo: "COMPRAS_ANULAR_CON_CAJA_CERRADA",
          clave: "compras.error.anular_con_caja_cerrada",
          presentacion: "AVISO",
        }}
      />,
    );
    await expect
      .element(
        page.getByText("La caja ya cerró. Corregilo con un ajuste en el día de hoy, con motivo."),
      )
      .toBeVisible();
    await expect.element(page.getByRole("link", { name: "Caja" })).toHaveAttribute("href", "/caja");
  });

  it("otro error no lleva enlace", async () => {
    await render(
      <ErrorDeRespuesta
        error={{
          codigo: "COMPRAS_ACCION_NO_PERMITIDA",
          clave: "compras.error.sin_permiso",
          presentacion: "AVISO",
        }}
      />,
    );
    expect(page.getByRole("link").query()).toBeNull();
  });
});
