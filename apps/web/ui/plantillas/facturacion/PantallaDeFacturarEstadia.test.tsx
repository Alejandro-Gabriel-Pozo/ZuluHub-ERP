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
import type { EstadiaParaFacturar } from "./modelo-de-factura-de-estadia";
import {
  PantallaDeFacturarEstadia,
  type PropsDePantallaDeFacturarEstadia,
} from "./PantallaDeFacturarEstadia.cliente";

/** Facturar una estadía en Chromium: todo marcado, se revisa lo que armó el servidor, el pedido no lleva importes y un triple toque es una emisión. */

const ESTADIA = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const CARGO = "1f2e3d4c-5b6a-4978-8a9b-0c1d2e3f4a5b";

const VISTA: EstadiaParaFacturar = {
  pendientes: {
    noches: [
      { noche: "2026-12-20", importe: "1000.00" },
      { noche: "2026-12-21", importe: "1000.00" },
    ],
    consumos: [{ cargoId: CARGO, importe: "500.00" }],
  },
  numerosDeTicket: { [CARGO]: 12 },
  renglones: [
    {
      descripcion: "Noche de alojamiento, 1 habitación tipo Doble, del 20/12 al 22/12/2026",
      cantidad: "2.0000",
      precioUnitario: "1000.000000",
      alicuota: "21",
      importe: "2000.00",
    },
  ],
  total: "2500.00",
};

afterEach(async () => {
  restaurarConexion();
  await page.viewport(390, 844);
});

const pantalla = (props: Partial<PropsDePantallaDeFacturarEstadia> = {}) => (
  <PantallaDeFacturarEstadia
    estadiaId={ESTADIA}
    estadia={VISTA}
    discriminaIva
    puntosDeVenta={[PUNTO_1]}
    verVista={() => Promise.resolve({ ok: true, dato: VISTA })}
    emitir={servidorFalso().emitir}
    irA={() => undefined}
    esperaEntreVerificacionesMs={20}
    {...props}
  />
);

const casilla = (nombre: RegExp) => page.getByRole("checkbox", { name: nombre });

describe("facturar una estadía", () => {
  it("todo marcado; se revisa lo que armó el servidor y el pedido lleva la selección, sin ningún importe, y un triple toque es una emisión", async () => {
    const servidor = servidorFalso();
    const pedidas: unknown[] = [];
    await render(
      pantalla({
        emitir: servidor.emitir,
        verVista: (p) => {
          pedidas.push(p);
          return Promise.resolve({ ok: true, dato: VISTA });
        },
      }),
    );
    for (const n of [/20\/12\/2026/, /21\/12\/2026/, /Venta N\.º 12/]) {
      await expect.element(casilla(n)).toBeChecked();
    }
    await userEvent.click(casilla(/21\/12\/2026/));
    await tildarLaCondicionSiHaceFalta();
    await userEvent.click(boton("Siguiente"));
    await expect.element(page.getByText("$ 2.500,00")).toBeVisible();
    expect(pedidas).toEqual([{ estadiaId: ESTADIA, noches: ["2026-12-20"], consumos: [CARGO] }]);
    const emitir = boton("Emitir factura");
    tocar(emitir);
    tocar(emitir);
    tocar(emitir);
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    const { clave, ...pedido } = servidor.pedidos[0] as Record<string, unknown>;
    expect(clave).toEqual(expect.any(String));
    expect(pedido).toEqual({
      estadiaId: ESTADIA,
      puntoDeVentaId: PUNTO_1.id,
      receptor: {
        nombre: null,
        documento: { tipo: "SIN_IDENTIFICAR" },
        condicionIva: "CONSUMIDOR_FINAL",
        domicilio: null,
      },
      condicionDeVenta: ["CONTADO"],
      noches: ["2026-12-20"],
      consumos: [CARGO],
    });
  });

  it("sin nada elegido no pasa a Revisar; accesible en los dos anchos", async () => {
    for (const [ancho, alto] of [
      [390, 2000],
      [1280, 1400],
    ] as const) {
      await page.viewport(ancho, alto);
      const { unmount } = await render(pantalla());
      expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
      for (const n of [/20\/12\/2026/, /21\/12\/2026/, /Venta N\.º 12/]) {
        await userEvent.click(casilla(n));
      }
      await tildarLaCondicionSiHaceFalta();
      await userEvent.click(boton("Siguiente"));
      await expect.element(casilla(/20\/12\/2026/)).toBeVisible();
      await unmount();
    }
  });
});
