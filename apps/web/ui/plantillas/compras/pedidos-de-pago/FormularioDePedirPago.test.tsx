import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { restaurarConexion, violacionesDeAccesibilidad } from "../../../pruebas/ayudas";
import { FormularioDePedirPago, type ResultadoDePedirPago } from "./FormularioDePedirPago.cliente";
import { textosDePedirPago } from "./textos-de-pedir-pago";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

/** Elegir facturas y enviar el pedido: el importe arranca en lo pendiente, sin elegir nada no se envía y un doble toque es UN envío. */
const FACTURA = "5d5d5d5d-1111-4222-8333-444444444444";
const FACTURAS = [
  { comprobanteId: FACTURA, nombre: "Factura A 0001-00000123", vence: null, pendiente: "1500.50" },
];
const enviar = () => page.getByRole("button", { name: "Enviar pedido", exact: true });

afterEach(async () => {
  restaurarConexion();
  await page.viewport(390, 844);
});

type Accion = (previo: ResultadoDePedirPago, datos: FormData) => Promise<ResultadoDePedirPago>;
const pantalla = (accion: Accion) =>
  render(
    <FormularioDePedirPago
      accion={accion}
      facturas={FACTURAS}
      rutaDeVuelta="/compras/proveedores/x"
      textos={textosDePedirPago()}
    />,
  );

describe("«Pedir el pago»", () => {
  it("sin facturas elegidas el envío está apagado", async () => {
    await pantalla(() => Promise.resolve({ estado: "INICIAL" }));
    await expect.element(enviar()).toBeDisabled();
  });

  it("manda la factura con lo pendiente y la nota; un doble toque es UN envío", async () => {
    const accion = vi.fn<Accion>(() => new Promise(() => undefined));
    const vista = await pantalla(accion);
    await page.getByRole("checkbox").click();
    await page.getByRole("textbox", { name: "Nota" }).fill("Pagar esta semana");
    expect(await violacionesDeAccesibilidad(vista.container)).toEqual([]);
    const boton = enviar().element() as HTMLButtonElement;
    boton.click();
    boton.click();
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect(datos.get(`factura:${FACTURA}`)).toBe("1500.50");
    expect(datos.get("nota")).toBe("Pagar esta semana");
  });
});
