import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { PantallaDelPresupuesto } from "./PantallaDelPresupuesto";

/** La ficha del presupuesto en Chromium: subtotal y total llevan «$», como la lista. */
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const sinResponder = () => new Promise<never>(() => undefined);

describe("la ficha del presupuesto", () => {
  it("el subtotal de la sección y el total llevan el signo $", async () => {
    await render(
      <PantallaDelPresupuesto
        ficha={{
          id: "p1",
          numero: 7,
          cliente: "Cliente de prueba",
          titulo: "Viaje",
          subtitulo: null,
          destinatario: null,
          servicioDesde: null,
          servicioHasta: null,
          validezHasta: "2026-12-31",
          estado: "ENVIADO",
          vencido: false,
          total: "1234.5",
          motivoDeRechazo: null,
          motivoDeAnulacion: null,
          secciones: [
            {
              titulo: "Traslados",
              descripcion: null,
              renglones: [
                {
                  fecha: null,
                  descripcion: "Ida",
                  cantidad: "1",
                  precio: "300.00",
                  descuento: null,
                  importe: "300.00",
                },
              ],
            },
          ],
        }}
        acciones={{ anular: sinResponder, aceptar: sinResponder, rechazar: sinResponder }}
      />,
    );
    const filaDe = (rotulo: string) =>
      [...document.querySelectorAll("span")].find((e) => e.textContent === rotulo)?.parentElement
        ?.textContent;
    expect(filaDe("Subtotal de la sección")).toBe("Subtotal de la sección$ 300,00");
    expect(filaDe("Total")).toBe("Total$ 1.234,50");
  });
});
