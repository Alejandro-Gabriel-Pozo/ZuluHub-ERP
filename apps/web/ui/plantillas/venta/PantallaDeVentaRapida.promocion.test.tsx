import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { violacionesDeAccesibilidad, tocar } from "../../pruebas/ayudas";
import type { CobroPreparado, VentaCobrada } from "../cobrar/modelo-de-cobro";
import { textosDeCobrar } from "../cobrar/textos-de-cobrar";
import { PantallaDeVentaRapida } from "./PantallaDeVentaRapida.cliente";
import type { CotizacionDeLaVenta } from "./modelo-de-la-cuenta";
import type { PromocionParaLaVenta } from "./modelo-de-venta-de-promocion";
import { textosDeLaVenta, type ProductoDeLaVenta } from "./modelo-de-venta-rapida";
import { textosDeVentaDePromocion } from "./textos-de-venta-de-promocion";
import { ESPERA_AL_ABRIR_EL_COBRO_MS } from "./useAperturaDelCobro.cliente";
import { frenarElReloj, hasta, pasar } from "../../pruebas/reloj-falso";

/**
 * La venta de una promoción en el MOSTRADOR (E8-T10, PR-E2b), con las mismas piezas del salón: la sección «Promociones» al final, la hoja, la línea en la cuenta (el nombre del combo, sus platos
 * debajo y el importe que cotiza el servidor), lo que viaja al cotizar y al cobrar (el combo y sus elecciones, nunca un precio) y el doble toque en «Agregar» y en «Cobrar».
 */
const medialuna: ProductoDeLaVenta = {
  id: "medialuna",
  nombre: "Medialuna",
  seccionId: "comer",
  unidadDeVentaId: "UNIDAD",
  codigo: null,
  codigoDeBarras: null,
  pasoMinimo: "1.0000",
  porcionesOfrecidas: [],
  variante: null,
  grupos: [],
  familia: null,
  nombreEnLaFamilia: null,
  posicionEnLaFamilia: null,
  precio: { tipo: "BASE", importe: "800.00" },
};
const PROMO: PromocionParaLaVenta = {
  id: "promo-1",
  nombre: "Menú ejecutivo",
  precio: "5000.000000",
  lugares: [
    {
      cantidad: 1,
      fijo: true,
      elegibles: [{ productoId: "hamburguesa", nombre: "Hamburguesa", medidas: [], grupos: [] }],
    },
    {
      cantidad: 1,
      fijo: false,
      elegibles: [
        { productoId: "soda", nombre: "Soda", medidas: [], grupos: [] },
        { productoId: "agua", nombre: "Agua", medidas: [], grupos: [] },
      ],
    },
  ],
};
const LISTO: CobroPreparado = {
  estado: "LISTO",
  cajaId: "caja-1",
  opciones: {
    medios: [
      {
        id: "m-efectivo",
        tipo: "EFECTIVO",
        nombre: null,
        cuentas: [],
        datosQuePide: { cupon: false, ultimos4: false, marca: false, cuotas: false, dni: false },
        datosQueSePiden: { cupon: false, ultimos4: false, marca: false, cuotas: false, dni: false },
      },
    ],
    marcasDeTarjeta: [],
  },
};
const VENTA: VentaCobrada = {
  ticketId: "t1",
  ejemplarId: "e1",
  numero: 7,
  estado: "COBRADO",
  total: { moneda: "ARS", monto: "5000.00" },
  cobros: [
    {
      medioDePagoId: "m-efectivo",
      cuentaDeCobroId: null,
      importe: { moneda: "ARS", monto: "5000.00" },
    },
  ],
};
/** La cotización del servidor: el combo a su precio, una línea por cada línea del pedido. */
const cotizacion = (cantidad: number): CotizacionDeLaVenta => ({
  total: { moneda: "ARS", monto: `${5000 * cantidad}.00` },
  lineas: Array.from({ length: cantidad }, () => ({
    precioUnitario: { moneda: "ARS", monto: "5000.00" },
    importe: { moneda: "ARS", monto: "5000.00" },
  })),
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function pantalla(opciones: { promociones?: boolean } = {}) {
  // La cuenta va al costado en una pantalla ancha: se ve sin abrir «Ver cuenta».
  await page.viewport(1280, 800);
  const cotizar = vi.fn<(p: unknown) => Promise<Respuesta<CotizacionDeLaVenta>>>((p) =>
    Promise.resolve({
      ok: true,
      dato: cotizacion((p as { lineas: readonly unknown[] }).lineas.length),
    }),
  );
  const cobrar = vi.fn<(p: unknown) => Promise<Respuesta<VentaCobrada>>>(() =>
    Promise.resolve({ ok: true, dato: VENTA }),
  );
  await render(
    <PantallaDeVentaRapida
      secciones={[{ id: "comer", nombre: "Para comer" }]}
      productos={[medialuna]}
      textos={textosDeLaVenta()}
      promociones={
        opciones.promociones === false
          ? undefined
          : { lista: [PROMO], textos: textosDeVentaDePromocion() }
      }
      cotizar={cotizar}
      cobro={{
        preparado: LISTO,
        textos: textosDeCobrar(),
        cobrar,
        anular: vi.fn(),
        imprimir: vi.fn(),
        rutaParaAbrirLaCaja: null,
      }}
    />,
  );
  return { cotizar, cobrar };
}

const tarjeta = () => page.getByRole("button", { name: /Menú ejecutivo/ });
const agregar = () => page.getByRole("button", { name: /^Agregar/ });
const cobrarBoton = () => page.getByRole("button", { name: "Cobrar", exact: true });
const elegirSoda = async () => {
  await userEvent.click(tarjeta());
  await userEvent.click(page.getByRole("radio", { name: "Soda", exact: true }));
};

describe("la venta de una promoción en el mostrador", () => {
  it("sin promociones no hay sección; con una búsqueda que no la nombra, tampoco", async () => {
    await pantalla({ promociones: false });
    expect(page.getByText("Promociones", { exact: true }).elements()).toHaveLength(0);
  });

  it("la sección «Promociones» muestra el combo con su precio y se esconde al elegir una sección", async () => {
    await pantalla();
    await expect.element(page.getByRole("heading", { name: "Promociones" })).toBeVisible();
    await expect.element(tarjeta()).toHaveTextContent("Menú ejecutivo$ 5.000,00");
    await userEvent.click(page.getByRole("button", { name: "Para comer" }));
    expect(page.getByRole("heading", { name: "Promociones" }).elements()).toHaveLength(0);
  });

  it("«Agregar» queda apagado hasta elegir; la línea muestra el combo, sus platos y el importe del servidor", async () => {
    const { cotizar } = await pantalla();
    await userEvent.click(tarjeta());
    await expect.element(agregar()).toBeDisabled();
    await userEvent.click(page.getByRole("radio", { name: "Soda", exact: true }));
    await userEvent.click(agregar());
    await expect.element(page.getByText("1 Menú ejecutivo")).toBeVisible();
    await expect.element(page.getByText("Hamburguesa")).toBeVisible();
    await expect.element(page.getByText("Soda", { exact: true })).toBeVisible();
    await expect.poll(() => document.querySelector("[data-total]")?.textContent).toBe("$ 5.000,00");
    const pedido = cotizar.mock.calls.at(-1)?.[0] as { lineas: Record<string, unknown>[] };
    expect(pedido.lineas).toEqual([
      {
        promocion: {
          productoId: "promo-1",
          elecciones: [
            { posicion: 1, unidad: 1, opcionIds: [] },
            { posicion: 2, unidad: 1, productoId: "soda", opcionIds: [] },
          ],
        },
      },
    ]);
  });

  it("una promoción igual agregada otra vez es otra línea, y «Quitar» saca solo esa", async () => {
    await pantalla();
    await elegirSoda();
    await userEvent.click(agregar());
    await userEvent.click(tarjeta());
    await userEvent.click(page.getByRole("radio", { name: "Agua", exact: true }));
    await userEvent.click(agregar());
    await expect
      .poll(() => document.querySelector("[data-total]")?.textContent)
      .toBe("$ 10.000,00");
    expect(page.getByText("1 Menú ejecutivo").elements()).toHaveLength(2);
    await userEvent.click(page.getByRole("button", { name: "Quitar" }).first());
    await expect.poll(() => document.querySelector("[data-total]")?.textContent).toBe("$ 5.000,00");
    await expect.element(page.getByText("Agua", { exact: true })).toBeVisible();
  });

  it("DOBLE TOQUE en «Agregar»: una sola línea", async () => {
    await pantalla();
    await elegirSoda();
    await userEvent.dblClick(agregar());
    expect(page.getByText("1 Menú ejecutivo").elements()).toHaveLength(1);
  });

  it("al cobrar viaja el combo y sus elecciones con su id de línea, sin precio ni cantidad; el doble toque en «Cobrar» cobra una sola vez", async () => {
    const { cobrar } = await pantalla();
    await elegirSoda();
    await userEvent.click(agregar());
    await expect.element(cobrarBoton()).toBeEnabled();
    const deLaBarra = cobrarBoton().element();
    frenarElReloj();
    tocar(cobrarBoton());
    await hasta(() => {
      const deLaHoja = cobrarBoton().query();
      return (
        deLaHoja !== null && deLaHoja !== deLaBarra && !(deLaHoja as HTMLButtonElement).disabled
      );
    });
    tocar(cobrarBoton());
    await hasta();
    expect(cobrar).not.toHaveBeenCalled();
    await pasar(ESPERA_AL_ABRIR_EL_COBRO_MS - 1);
    tocar(cobrarBoton());
    await hasta();
    expect(cobrar).not.toHaveBeenCalled();
    await pasar(1);
    vi.useRealTimers();
    await userEvent.click(cobrarBoton());
    await expect.element(page.getByText("Ticket N.º 7")).toBeVisible();
    expect(cobrar).toHaveBeenCalledTimes(1);
    const pedido = cobrar.mock.calls[0]?.[0] as { lineas: Record<string, unknown>[] };
    expect(pedido.lineas).toHaveLength(1);
    expect(Object.keys(pedido.lineas[0] ?? {}).sort()).toEqual(["lineaId", "promocion"]);
    expect(pedido.lineas[0]).toMatchObject({
      promocion: { productoId: "promo-1" },
    });
  });

  it("sin violaciones de accesibilidad con la promoción en la cuenta", async () => {
    await pantalla();
    await elegirSoda();
    await userEvent.click(agregar());
    await expect.element(page.getByText("1 Menú ejecutivo")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});
