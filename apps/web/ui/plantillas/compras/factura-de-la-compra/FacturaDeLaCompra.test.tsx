import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  avisaAlSalir,
  restaurarConexion,
  tocar,
  violacionesDeAccesibilidad,
} from "../../../pruebas/ayudas";
import { renglonesDeLaCompra } from "../reemplazo/modelo-de-reemplazo";
import { FormularioDeCargarLaFactura } from "./FormularioDeCargarLaFactura.cliente";
import { textosDeFacturaDeLaCompra } from "./textos-de-factura-de-la-compra";
import { PUNTOS_DE_VENTA_FALSOS } from "../puntos-de-venta-falsos";

/**
 * «Cargar factura» sobre una compra ya recibida, en Chromium: el producto y la cantidad vienen precargados; el CUIT se pide solo si el proveedor no lo tiene; el pedido lleva la clave del intento y la compra; un doble toque es UNA petición.
 */
const COMPRA = "6e6e6e6e-1111-4222-8333-444444444444";
const textos = textosDeFacturaDeLaCompra();

afterEach(async () => {
  restaurarConexion();
  await page.viewport(390, 844);
});

function servidorFalso(avisos = { masCantidad: false, otroPrecio: false }) {
  const pedidos: Record<string, unknown>[] = [];
  const consultas: unknown[] = [];
  return {
    pedidos,
    consultas,
    avisar: (pedido: unknown) => {
      consultas.push(pedido);
      return Promise.resolve({ ok: true as const, dato: avisos });
    },
    enviar: (pedido: unknown) => {
      pedidos.push(pedido as Record<string, unknown>);
      return Promise.resolve({
        ok: true as const,
        dato: { comprobanteId: "7f7f7f7f-1111-4222-8333-444444444444", yaExistia: false },
      });
    },
    cotizarFactura: () =>
      Promise.resolve({
        ok: true as const,
        dato: {
          lineas: [{ netoDeLinea: "2000.00", ivaDeLinea: "0.00" }],
          totalCalculado: "2000.00",
          totalSegunFactura: "2000.00",
          totalCoincide: true,
          diferenciaDelTotal: { estado: "IGUAL" as const, diferencia: "0.00", tope: "1.00" },
        },
      }),
  };
}

const formularioQueSale = (
  servidor: ReturnType<typeof servidorFalso>,
  irA: () => void,
  pideCuit = false,
) => (
  <FormularioDeCargarLaFactura
    puntosDeVenta={PUNTOS_DE_VENTA_FALSOS}
    proveedorId="proveedor-de-prueba"
    textos={textos}
    hoy="2026-12-22"
    recepcionId={COMPRA}
    renglones={renglonesDeLaCompra([
      {
        numero: 1,
        producto: "Harina 000",
        cantidadEnStock: "2000.0000",
        unidadDeStockId: "GRAMO",
        alicuotaDeLaFicha: "10.5",
      },
    ])}
    pideCuit={pideCuit}
    cotizarFactura={servidor.cotizarFactura}
    avisar={servidor.avisar}
    enviar={servidor.enviar}
    esperaDeLaLecturaMs={10}
    irA={irA}
  />
);

const formulario = (servidor: ReturnType<typeof servidorFalso>, pideCuit = false) =>
  formularioQueSale(servidor, () => undefined, pideCuit);

describe("FormularioDeCargarLaFactura", () => {
  it("precarga la cantidad recibida, deja el precio vacío y el botón apagado hasta completar; un doble toque es UNA petición con la compra y la clave", async () => {
    const servidor = servidorFalso();
    await render(formulario(servidor));
    await expect.element(page.getByLabelText("Cantidad facturada")).toHaveValue("2.000");
    await expect.element(page.getByLabelText("Precio neto")).toHaveValue("");
    const boton = page.getByRole("button", { name: "Cargar factura", exact: true });
    await expect.element(boton).toBeDisabled();
    await userEvent.selectOptions(page.getByLabelText("Tipo"), "FACTURA_C");
    await userEvent.selectOptions(page.getByLabelText("Punto de venta"), "1");
    await userEvent.fill(page.getByLabelText("Número"), "12");
    await userEvent.fill(page.getByLabelText("Fecha de la factura"), "2026-12-20");
    await userEvent.fill(page.getByLabelText("Precio neto"), "1");
    await userEvent.fill(page.getByLabelText("Total según la factura"), "2000");
    await expect.element(boton).toBeEnabled();
    tocar(boton);
    tocar(boton);
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    expect(servidor.pedidos[0]).toMatchObject({ recepcionId: COMPRA });
    expect(Object.keys(servidor.pedidos[0] ?? {}).sort()).toEqual([
      "clave",
      "factura",
      "recepcionId",
    ]);
  });

  it("el IVA arranca con el de la ficha y se puede cambiar: el que se ve es el que sale", async () => {
    const servidor = servidorFalso({ masCantidad: false, otroPrecio: false });
    await render(formulario(servidor));
    await userEvent.selectOptions(page.getByLabelText("Tipo"), "FACTURA_A");
    const iva = page.getByLabelText("IVA: Harina 000");
    await expect.element(iva).toHaveValue("10.5");
    await userEvent.fill(page.getByLabelText("Precio neto"), "3");
    await vi.waitFor(() =>
      expect(servidor.consultas.at(-1)).toMatchObject({ lineas: [{ alicuota: "10.5" }] }),
    );
    await userEvent.selectOptions(iva, "21");
    await vi.waitFor(() =>
      expect(servidor.consultas.at(-1)).toMatchObject({ lineas: [{ alicuota: "21" }] }),
    );
  });

  it("el CUIT se pide solo si el proveedor no lo tiene, y cumple accesibilidad", async () => {
    const sinPedirlo = await render(formulario(servidorFalso()));
    await expect.element(page.getByLabelText("CUIT", { exact: false })).not.toBeInTheDocument();
    await sinPedirlo.unmount();
    await render(formulario(servidorFalso(), true));
    await expect.element(page.getByLabelText("CUIT", { exact: false })).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("los avisos del servidor se muestran y no frenan: el botón queda disponible", async () => {
    const servidor = servidorFalso({ masCantidad: true, otroPrecio: true });
    await render(formulario(servidor));
    await userEvent.selectOptions(page.getByLabelText("Tipo"), "FACTURA_C");
    await userEvent.fill(page.getByLabelText("Precio neto"), "3");
    await expect.element(page.getByText(textos.masCantidad)).toBeVisible();
    await expect.element(page.getByText(textos.otroPrecio)).toBeVisible();
    expect(servidor.consultas.at(-1)).toEqual({
      recepcionId: COMPRA,
      lineas: [{ renglon: 1, cantidadFacturada: "2000", precioNeto: "3", alicuota: null }],
    });
    await userEvent.selectOptions(page.getByLabelText("Punto de venta"), "1");
    await userEvent.fill(page.getByLabelText("Número"), "12");
    await userEvent.fill(page.getByLabelText("Fecha de la factura"), "2026-12-20");
    await userEvent.fill(page.getByLabelText("Total según la factura"), "6000");
    await expect.element(page.getByRole("button", { name: "Cargar factura" })).toBeEnabled();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });
});

describe("cargar la factura sin guardar", () => {
  it("el «Período» escrito y borrado no deja avisando", async () => {
    await render(formularioQueSale(servidorFalso(), () => undefined));
    await userEvent.fill(page.getByLabelText("Período"), "2026-11-01");
    await vi.waitFor(() => expect(avisaAlSalir()).toBe(true));
    await userEvent.fill(page.getByLabelText("Período"), "");
    await vi.waitFor(() => expect(avisaAlSalir()).toBe(false));
  });

  it("lo precargado no avisa; con algo escrito avisa; borrado, no; guardada se apaga antes de salir", async () => {
    const servidor = servidorFalso();
    const avisabaAlSalir: boolean[] = [];
    await render(formularioQueSale(servidor, () => avisabaAlSalir.push(avisaAlSalir())));
    expect(avisaAlSalir()).toBe(false);
    await userEvent.fill(page.getByLabelText("Precio neto"), "1");
    await vi.waitFor(() => expect(avisaAlSalir()).toBe(true));
    await userEvent.fill(page.getByLabelText("Precio neto"), "");
    await vi.waitFor(() => expect(avisaAlSalir()).toBe(false));
    await userEvent.selectOptions(page.getByLabelText("Tipo"), "FACTURA_C");
    await userEvent.selectOptions(page.getByLabelText("Punto de venta"), "1");
    await userEvent.fill(page.getByLabelText("Número"), "12");
    await userEvent.fill(page.getByLabelText("Fecha de la factura"), "2026-12-20");
    await userEvent.fill(page.getByLabelText("Precio neto"), "1");
    await userEvent.fill(page.getByLabelText("Total según la factura"), "2000");
    const boton = page.getByRole("button", { name: "Cargar factura", exact: true });
    await expect.element(boton).toBeEnabled();
    expect(avisaAlSalir()).toBe(true);
    tocar(boton);
    await vi.waitFor(() => expect(avisabaAlSalir).toEqual([false]));
  });
});
