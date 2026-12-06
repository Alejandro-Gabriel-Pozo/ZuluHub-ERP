import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { textosDeAnonimizar } from "./textos-de-anonimizar";
import { VistaDePersonaAnonimizada } from "./VistaDePersonaAnonimizada";

/** Cómo se ve una persona anonimizada: el estado, que sus datos personales ya no están y que los comprobantes se conservan; nada más y sin nada para editar. */
describe("VistaDePersonaAnonimizada", () => {
  it("muestra «Anonimizada», «Datos personales: Eliminados» y que los comprobantes ya emitidos se conservan; accesible, sin botones ni campos", async () => {
    await render(<VistaDePersonaAnonimizada textos={textosDeAnonimizar({})} />);
    await expect.element(page.getByText("Anonimizada")).toBeVisible();
    await expect.element(page.getByText("Datos personales: Eliminados")).toBeVisible();
    await expect
      .element(page.getByText("Los comprobantes ya emitidos se conservan."))
      .toBeVisible();
    expect(page.getByRole("button").elements()).toHaveLength(0);
    expect(page.getByRole("textbox").elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });
});
