import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { PantallaDelPresupuesto } from "./PantallaDelPresupuesto";

/** La ficha del presupuesto en Chromium: todos los importes (precio, importe del renglón, subtotal y total) llevan «$», a partir del texto decimal del servidor. */
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const sinResponder = () => new Promise<never>(() => undefined);
const acciones = {
  firmar: sinResponder,
  anular: sinResponder,
  aceptar: sinResponder,
  rechazar: sinResponder,
};

describe("la ficha del presupuesto", () => {
  it("el precio, el importe del renglón, el subtotal y el total llevan el signo $, una sola vez", async () => {
    await render(
      <PantallaDelPresupuesto
        acciones={acciones}
        referencias={[]}
        ficha={{
          id: "p1",
          numero: 7,
          cliente: "Cliente de prueba",
          titulo: "Título de prueba",
          subtitulo: null,
          destinatario: null,
          servicioDesde: null,
          servicioHasta: null,
          validezHasta: "2026-12-31",
          estado: "ENVIADO",
          vencido: false,
          confirmarAlAceptar: false,
          conPdf: false,
          total: "2469",
          motivoDeRechazo: null,
          motivoDeAnulacion: null,
          secciones: [
            {
              titulo: "Sección de prueba",
              descripcion: null,
              renglones: [
                {
                  fecha: null,
                  descripcion: "Renglón de prueba",
                  cantidad: "2",
                  precio: "617.25",
                  descuento: null,
                  importe: "1234.5",
                },
              ],
            },
          ],
        }}
      />,
    );
    const texto = () => document.body.textContent;
    await expect.poll(texto).toContain("2 × Renglón de prueba · $ 617,25$ 1.234,50");
    expect(texto()).toContain("Subtotal de la sección$ 1.234,50");
    expect(texto()).toContain("Total$ 2.469,00");
    expect(texto()).not.toContain("$ $");
  });
});
