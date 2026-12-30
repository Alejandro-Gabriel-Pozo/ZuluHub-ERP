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
  adjuntos: [],
};
const descargar = () => Promise.resolve(null);

describe("PantallaDeRespuestas", () => {
  it("muestra pedido, remitente, fecha de Argentina, asunto y el texto como TEXTO; una confiable no lleva marca", async () => {
    await render(
      <PantallaDeRespuestas respuestas={[base]} textos={textos} descargar={descargar} />,
    );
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
        descargar={descargar}
      />,
    );
    await expect.element(page.getByText("Dudosa", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Sin asignar", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Desconocida", { exact: true })).toBeVisible();
  });

  it("sin respuestas dice «Sin resultados»", async () => {
    await render(<PantallaDeRespuestas respuestas={[]} textos={textos} descargar={descargar} />);
    await expect.element(page.getByText("Sin resultados")).toBeVisible();
  });

  it("los archivos guardados se bajan, los que no se guardaron dicen por qué y una descarga que falla se avisa en su archivo", async () => {
    const pedidos: string[] = [];
    await render(
      <PantallaDeRespuestas
        respuestas={[
          {
            ...base,
            adjuntos: [
              { adjuntoId: "a1", nombre: "transferencia.pdf", incrustado: false, motivo: null },
              { adjuntoId: "a2", nombre: "retencion.docx", incrustado: false, motivo: "MACROS" },
              { adjuntoId: "a3", nombre: "video.mp4", incrustado: false, motivo: "FORMATO" },
            ],
          },
        ]}
        textos={textos}
        descargar={(respuesta, id) => {
          pedidos.push(`${respuesta}/${id}`);
          return Promise.resolve(null);
        }}
      />,
    );
    await expect.element(page.getByText(textos.motivos.MACROS)).toBeVisible();
    await expect
      .element(page.getByText(`${textos.noSeGuardo}: ${textos.motivos.FORMATO}`))
      .toBeVisible();
    // Uno solo, y para el lector de pantalla dice qué archivo baja.
    expect(page.getByRole("button").elements()).toHaveLength(1);
    await page.getByRole("button", { name: `${textos.descargar} transferencia.pdf` }).click();
    await expect.element(page.getByText(textos.noDisponible)).toBeVisible();
    expect(pedidos).toEqual(["1/a1"]);
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("las imágenes que venían dentro del correo van plegadas debajo, no ocultas; un archivo común queda a la vista", async () => {
    await render(
      <PantallaDeRespuestas
        respuestas={[
          {
            ...base,
            adjuntos: [
              { adjuntoId: "a1", nombre: "pago.jpg", incrustado: false, motivo: null },
              { adjuntoId: "a2", nombre: "logo.png", incrustado: true, motivo: null },
              { adjuntoId: "a3", nombre: "logo.gif", incrustado: true, motivo: "FORMATO" },
              { adjuntoId: "a4", nombre: "nota.pdf", incrustado: true, motivo: null },
            ],
          },
        ]}
        textos={textos}
        descargar={descargar}
      />,
    );
    await expect.element(page.getByText("pago.jpg")).toBeVisible();
    await expect.element(page.getByText("nota.pdf")).toBeVisible();
    await expect.element(page.getByText("logo.png")).not.toBeVisible();
    await page.getByText("Imágenes dentro del correo (2)").click();
    await expect.element(page.getByText("logo.png")).toBeVisible();
    await expect.element(page.getByText("logo.gif")).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });
});
