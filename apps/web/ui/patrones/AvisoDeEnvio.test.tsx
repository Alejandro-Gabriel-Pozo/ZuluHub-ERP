import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { restaurarConexion, simularConexion, violacionesDeAccesibilidad } from "../pruebas/ayudas";
import { AvisoDeEnvio } from "./AvisoDeEnvio";

afterEach(restaurarConexion);

const incierto = (sinRespuesta: boolean) => ({ estado: { tipo: "incierto" }, sinRespuesta });
const AGREGADO = "No entregues la plata hasta que figure.";

describe("AvisoDeEnvio", () => {
  it("mientras verifica dice que todavía no se sabe; en efectivo, que no se entregue la plata", async () => {
    await render(<AvisoDeEnvio operacion="devolucion" envio={incierto(false)} enEfectivo />);
    await expect
      .element(
        page.getByText(`Verificando la devolución. Todavía no se sabe si entró. ${AGREGADO}`),
      )
      .toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin efectivo no lleva el agregado; agotados los reintentos, que todavía no figura", async () => {
    await render(<AvisoDeEnvio operacion="cobro" envio={incierto(true)} />);
    await expect
      .element(
        page.getByText(
          "Todavía no figura el cobro. Volvé a tocar “Cobrar”: si el anterior entró, no se cobra dos veces.",
        ),
      )
      .toBeVisible();
    await expect.element(page.getByText(AGREGADO)).not.toBeInTheDocument();
  });

  it("sin conexión no dice nada (lo dice la franja); confirmado, tampoco", async () => {
    simularConexion(false);
    await render(<AvisoDeEnvio operacion="cobro" envio={incierto(true)} />);
    await expect.element(page.getByText(/Todavía no figura/)).not.toBeInTheDocument();
    simularConexion(true);
    await render(
      <AvisoDeEnvio
        operacion="venta_a_cuenta"
        envio={{ estado: { tipo: "hecho" }, sinRespuesta: false }}
      />,
    );
    await expect.element(page.getByText(/venta a cuenta/)).not.toBeInTheDocument();
  });
});
