import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { restaurarConexion, tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import {
  boton,
  PUNTO_1,
  servidorFalso,
  tildarLaCondicionSiHaceFalta,
} from "../../pruebas/ayudas-de-emision";
import {
  PantallaDeFacturarSena,
  type PropsDePantallaDeFacturarSena,
} from "./PantallaDeFacturarSena.cliente";

/** Facturar una seña en Chromium: se revisa lo cobrado, el pedido no lleva importes y un triple toque es una emisión. */

const ESTADIA = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const COBRO = "1f2e3d4c-5b6a-4978-8a9b-0c1d2e3f4a5b";

afterEach(async () => {
  restaurarConexion();
  await page.viewport(390, 844);
});

const pantalla = (props: Partial<PropsDePantallaDeFacturarSena> = {}) => (
  <PantallaDeFacturarSena
    estadiaId={ESTADIA}
    cobroId={COBRO}
    sena={{ total: "500.00", descripcion: "Seña de la estadía del 20/12 al 22/12/2026" }}
    discriminaIva
    puntosDeVenta={[PUNTO_1]}
    emitir={servidorFalso().emitir}
    irA={() => undefined}
    esperaEntreVerificacionesMs={20}
    {...props}
  />
);

const iva = () => page.getByRole("combobox", { name: "IVA" });

describe("facturar una seña", () => {
  it("pide la alícuota, revisa lo cobrado y un triple toque es una emisión sin ningún importe", async () => {
    const servidor = servidorFalso();
    await render(pantalla({ emitir: servidor.emitir }));
    await tildarLaCondicionSiHaceFalta();
    await userEvent.click(boton("Siguiente"));
    // Sin alícuota no se avanza.
    await expect.element(iva()).toBeVisible();
    await userEvent.selectOptions(iva(), "21");
    await userEvent.click(boton("Siguiente"));
    await expect
      .element(page.getByText("Seña de la estadía del 20/12 al 22/12/2026"))
      .toBeVisible();
    const emitir = boton("Emitir factura");
    tocar(emitir);
    tocar(emitir);
    tocar(emitir);
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    const { clave, ...pedido } = servidor.pedidos[0] as Record<string, unknown>;
    expect(clave).toEqual(expect.any(String));
    expect(pedido).toEqual({
      estadiaId: ESTADIA,
      cobroId: COBRO,
      puntoDeVentaId: PUNTO_1.id,
      receptor: {
        nombre: null,
        documento: { tipo: "SIN_IDENTIFICAR" },
        condicionIva: "CONSUMIDOR_FINAL",
        domicilio: null,
      },
      condicionDeVenta: ["CONTADO"],
      alicuota: "21",
    });
  });

  it("si el emisor no discrimina IVA no se pide ni viaja la alícuota; sin fallas de accesibilidad", async () => {
    const servidor = servidorFalso();
    await render(pantalla({ emitir: servidor.emitir, discriminaIva: false }));
    expect(iva().elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await tildarLaCondicionSiHaceFalta();
    await userEvent.click(boton("Siguiente"));
    await userEvent.click(boton("Emitir factura"));
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    expect(servidor.pedidos[0]).not.toHaveProperty("alicuota");
  });
});
