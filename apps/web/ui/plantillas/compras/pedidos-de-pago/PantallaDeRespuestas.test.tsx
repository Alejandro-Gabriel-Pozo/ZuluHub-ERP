import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../../pruebas/ayudas";
import { PantallaDeRespuestas } from "./PantallaDeRespuestas";
import { textosDeRespuestas } from "./textos-de-respuestas";

/** «Respuestas a los pedidos de pago» en Chromium: las marcas según quién escribió y la verificación, el texto de un tercero como texto (nunca HTML) y el vacío. */
const textos = textosDeRespuestas();
const base = {
  id: "1",
  pedido: "PP-000001",
  sinAsignar: false,
  autenticidad: "CONFIABLE" as const,
  remitente: "administracion@hotel.test",
  asunto: "Re: Pedido de pago",
  cuerpo: "Pagado.\n<img src=x onerror=alert(1)>",
  recibidaEn: "2026-12-22T15:00:00.000Z",
};

describe("PantallaDeRespuestas", () => {
  it("muestra pedido, remitente, fecha de Argentina, asunto y el texto como TEXTO; una confiable no lleva marca", async () => {
    await render(<PantallaDeRespuestas respuestas={[base]} textos={textos} />);
    await expect.element(page.getByRole("heading", { name: "Pedido PP-000001" })).toBeVisible();
    await expect
      .element(page.getByText("administracion@hotel.test · 22/12/2026 12:00"))
      .toBeVisible();
    // Se lee tal cual, con sus renglones: el HTML de un tercero no se interpreta.
    expect(document.body.textContent).toContain("Pagado.\n<img src=x onerror=alert(1)>");
    expect(document.querySelector("img")).toBeNull();
    for (const marca of [textos.dudosa, textos.desconocida, textos.sinAsignar]) {
      await expect.element(page.getByText(marca, { exact: true })).not.toBeInTheDocument();
    }
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("marca la dudosa, la desconocida y la sin asignar", async () => {
    await render(
      <PantallaDeRespuestas
        respuestas={[
          { ...base, id: "2", autenticidad: "DUDOSA", sinAsignar: true },
          { ...base, id: "3", autenticidad: "DESCONOCIDA" },
        ]}
        textos={textos}
      />,
    );
    await expect.element(page.getByText("Dudosa", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Sin asignar", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Desconocida", { exact: true })).toBeVisible();
  });

  it("sin respuestas dice «Sin resultados»", async () => {
    await render(<PantallaDeRespuestas respuestas={[]} textos={textos} />);
    await expect.element(page.getByText("Sin resultados")).toBeVisible();
  });
});
