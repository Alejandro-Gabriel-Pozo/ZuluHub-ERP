import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { PantallaDeParaRevisar } from "./PantallaDeParaRevisar";
import { textosDeParaRevisar } from "./textos-de-para-revisar";

/** Previene: una factura a cuenta sin cargar que no diga qué la traba, o que muestre un código interno. */
const fila = (id: string, detalle: string | null) => ({
  id,
  tipo: "FACTURA_SIN_CARGAR" as const,
  persona: null,
  cuando: "2027-01-01T12:00:00.000Z",
  detalle,
  ticket: null,
  importe: { moneda: "ARS", monto: "3000.00" },
  comprobante: { tipo: "FACTURA_B", puntoDeVenta: 1, numero: Number(id) },
  numeroDeRevision: 0,
  revisada: false,
  revisadaPor: null,
  propia: false,
});

describe("Para revisar: factura a cuenta sin cargar", () => {
  it("muestra el motivo conocido y nunca el código", async () => {
    await render(
      <PantallaDeParaRevisar
        sucursales={[{ id: "s", nombre: "Centro" }]}
        sucursalId="s"
        pagina={{
          filas: [fila("1", "CUENTA_SUSPENDIDA"), fila("2", "SIN_PERMISO"), fila("3", null)],
          siguiente: null,
          pendientes: { deOtros: 3, propias: 0, hayMas: false },
        }}
        textos={textosDeParaRevisar()}
        marcar={() => async () => {}}
        puedeMarcar={false}
      />,
    );
    await expect.element(page.getByText(/Suspendida/)).toBeVisible();
    await expect.element(page.getByText(/Falta el permiso para cargar a la cuenta/)).toBeVisible();
    expect(document.body.textContent).not.toMatch(/CUENTA_SUSPENDIDA|SIN_PERMISO/);
  });
});
