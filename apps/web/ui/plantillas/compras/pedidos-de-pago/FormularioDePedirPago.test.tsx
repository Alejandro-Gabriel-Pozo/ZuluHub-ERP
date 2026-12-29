import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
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
const pantalla = (
  accion: Accion,
  facturas: Parameters<typeof FormularioDePedirPago>[0]["facturas"] = FACTURAS,
) =>
  render(
    <FormularioDePedirPago
      accion={accion}
      facturas={facturas}
      rutaDeVuelta="/compras/proveedores/x"
      textos={textosDePedirPago()}
      proveedor="Distribuidora Central"
    />,
  );

describe("«Pedir el pago»", () => {
  it("sin facturas elegidas el envío está apagado", async () => {
    await pantalla(() => Promise.resolve({ estado: "INICIAL" }));
    await expect.element(enviar()).toBeDisabled();
  });

  // Va antes de la que deja un envío sin terminar: React encola los envíos siguientes detrás de él.
  it("si los archivos pesan demasiado, ofrece sacar facturas o mandar sin archivos, y lo dice con el nombre", async () => {
    const accion = vi.fn<Accion>(() =>
      Promise.resolve({
        estado: "ERROR",
        error: {
          codigo: "COMPRAS_ACCION_NO_PERMITIDA",
          clave: "compras.error.sin_permiso",
          presentacion: "AVISO",
          campo: "archivos",
        },
      }),
    );
    const vista = await pantalla(accion);
    await page.getByRole("checkbox").click();
    await enviar().click();
    await expect
      .element(
        page.getByText(
          "Los archivos de Distribuidora Central pesan más de lo que admite un mail. Sacá facturas o mandalo sin archivos.",
        ),
      )
      .toBeVisible();
    expect(await violacionesDeAccesibilidad(vista.container)).toEqual([]);
    expect((accion.mock.calls[0]?.[1] as FormData).get("sinArchivos")).toBe("");

    await page.getByRole("button", { name: "Mandar sin archivos" }).click();
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(2));
    expect((accion.mock.calls[1]?.[1] as FormData).get("sinArchivos")).toBe("si");

    // Enter en la nota o en el importe NO elige «sin archivos»: es el envío común.
    await page.getByRole("textbox", { name: "Nota" }).click();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(3));
    expect((accion.mock.calls[2]?.[1] as FormData).get("sinArchivos")).toBe("");
    await page.getByRole("textbox", { name: /^Importe a pagar/ }).click();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(4));
    expect((accion.mock.calls[3]?.[1] as FormData).get("sinArchivos")).toBe("");

    // Volver a tocar el botón común no arrastra la elección.
    await enviar().click();
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(5));
    expect((accion.mock.calls[4]?.[1] as FormData).get("sinArchivos")).toBe("");

    await page.getByRole("button", { name: "Sacar facturas" }).click();
    await expect
      .element(page.getByRole("button", { name: "Sacar facturas" }))
      .not.toBeInTheDocument();
    await expect.element(page.getByRole("checkbox")).toBeChecked();
    await expect.element(page.getByRole("checkbox")).toHaveFocus();

    // Al cambiar las facturas elegidas el aviso de antes se va.
    await enviar().click();
    await expect.element(page.getByRole("button", { name: "Sacar facturas" })).toBeVisible();
    await page.getByRole("checkbox").click();
    await expect
      .element(page.getByRole("button", { name: "Sacar facturas" }))
      .not.toBeInTheDocument();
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

  it("una factura de un pedido cerrado avisa al elegirla y no traba: un doble toque es UN envío; sin pedido cerrado no avisa", async () => {
    const accion = vi.fn<Accion>(() => new Promise(() => undefined));
    const vista = await pantalla(accion, [
      {
        comprobanteId: FACTURA,
        nombre: "Factura A 0001-00000123",
        vence: null,
        pendiente: "10.00",
        pedidoCerrado: "PP-000001",
      },
      {
        comprobanteId: "6d6d6d6d-1111-4222-8333-444444444444",
        nombre: "Factura A 0001-00000124",
        vence: null,
        pendiente: "20.00",
        pedidoCerrado: null,
      },
    ]);
    const aviso = () => page.getByText(/está cerrado/).elements();
    await page.getByRole("checkbox", { name: /00000124/ }).click();
    expect(aviso()).toHaveLength(0);
    await page.getByRole("checkbox", { name: /00000123/ }).click();
    await expect
      .element(
        page.getByText(
          "La factura A 0001-00000123 ya se pidió en el pedido PP-000001, que está cerrado. Si la pedís de nuevo, revisá que no se haya pagado.",
        ),
      )
      .toBeVisible();
    expect(aviso()).toHaveLength(1);
    expect(await violacionesDeAccesibilidad(vista.container)).toEqual([]);
    const boton = enviar().element() as HTMLButtonElement;
    boton.click();
    boton.click();
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
  });

  it("con una nota de débito el aviso la nombra como lo que es", async () => {
    await pantalla(
      vi.fn<Accion>(() => new Promise(() => undefined)),
      [
        {
          comprobanteId: FACTURA,
          nombre: "Nota de débito A 0001-00000007",
          vence: null,
          pendiente: "10.00",
          pedidoCerrado: "PP-000002",
        },
      ],
    );
    await page.getByRole("checkbox", { name: /00000007/ }).click();
    await expect
      .element(
        page.getByText(
          "La nota de débito A 0001-00000007 ya se pidió en el pedido PP-000002, que está cerrado. Si la pedís de nuevo, revisá que no se haya pagado.",
        ),
      )
      .toBeVisible();
  });
});
