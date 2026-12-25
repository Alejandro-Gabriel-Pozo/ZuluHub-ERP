import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  errorDeCodigo,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { restaurarConexion, tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { MedioParaCobrar } from "../cobrar/modelo-de-cobro";
import { textosDeCobrar } from "../cobrar/textos-de-cobrar";
import { PantallaDeCobrarDeuda, type DeudaCobrada } from "./PantallaDeCobrarDeuda.cliente";
import type { HojaDeCobrarDeuda } from "./modelo-de-cobrar-deuda";
import { textosDeCobrarDeuda } from "./textos-de-cobrar-deuda";

/**
 * «Cobrar deuda» (DEC-CCL-030 a 032) en Chromium: qué arranca marcado, el pedido (marcadas en orden y neto en efectivo), la parte, el vuelto, el tope sin vuelto, el doble toque, los avisos, la deuda que
 * cambió (se vuelve a leer) y el recibo. Lo que valida de verdad lo decide el servidor.
 */
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const nada = { cupon: false, ultimos4: false, marca: false, cuotas: false, dni: false };
const MEDIOS: readonly MedioParaCobrar[] = [
  {
    id: "m-efectivo",
    tipo: "EFECTIVO",
    nombre: null,
    cuentas: [],
    datosQuePide: nada,
    datosQueSePiden: nada,
  },
  {
    id: "m-transferencia",
    tipo: "TRANSFERENCIA",
    nombre: null,
    cuentas: [],
    datosQuePide: nada,
    datosQueSePiden: nada,
  },
];
const deuda = (n: number, fecha: string) => ({
  cargoId: `cargo-${String(n)}`,
  documento: { tipo: "TICKET" as const, numero: 1040 + n, esDelSalon: true },
  fecha,
  falta: { moneda: "ARS", monto: "1000.00" },
  ticketId: `ticket-${String(n)}`,
});
const HOJA: HojaDeCobrarDeuda = {
  cliente: { id: "cliente-1", nombre: "Hotel Patagonia S.A." },
  total: { moneda: "ARS", monto: "2000.00" },
  deudas: [deuda(1, "2026-12-02"), deuda(2, "2026-12-09")],
  hayDeudaEnOtraSucursal: false,
  tieneSaldoAFavor: false,
  sucursal: "Centro",
  cajas: [
    {
      cajaId: "caja-1",
      nombre: "Caja 1",
      estado: "ABIERTA",
      fechaDeNegocio: "2026-12-14",
      jornadaVencida: false,
    },
  ],
  jornadaActual: { estado: "ABIERTA" },
  opciones: { medios: MEDIOS, marcasDeTarjeta: [] },
};
const COBRADA: DeudaCobrada = {
  total: { moneda: "ARS", monto: "1500.00" },
  imputaciones: [
    { cargoId: "cargo-2", importe: { moneda: "ARS", monto: "1000.00" } },
    { cargoId: "cargo-1", importe: { moneda: "ARS", monto: "500.00" } },
  ],
  yaExistia: false,
};

let contador = 0;
type Cobrar = (pedido: unknown) => Promise<Respuesta<DeudaCobrada>>;

async function pantalla(
  o: Partial<{
    hoja: HojaDeCobrarDeuda;
    puedeCobrar: boolean;
    motivo: string;
    ticketId: string;
    cobrar: Cobrar;
  }> = {},
) {
  const cobrar = vi.fn<Cobrar>(o.cobrar ?? (() => Promise.resolve({ ok: true, dato: COBRADA })));
  await render(
    <PantallaDeCobrarDeuda
      hoja={o.hoja ?? HOJA}
      textos={textosDeCobrarDeuda()}
      textosDeCobrar={textosDeCobrar()}
      puedeCobrar={o.puedeCobrar ?? true}
      motivoSinPermiso={o.motivo ?? null}
      cobrar={cobrar}
      ticketId={o.ticketId}
      nuevoId={() => `id-${String(++contador)}`}
      esperaEntreVerificacionesMs={10}
    />,
  );
  return { cobrar };
}

const importe = () => page.getByRole("textbox", { name: "Importe" }).first();
const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });
const marcas = () => page.getByRole("checkbox").elements() as HTMLInputElement[];

describe("PantallaDeCobrarDeuda", () => {
  afterEach(() => {
    restaurarConexion();
    router.refresh.mockClear();
  });

  it("arranca con la más antigua marcada, o con la del ticket por el que se llegó", async () => {
    await pantalla();
    expect(marcas().map((c) => c.checked)).toEqual([true, false]);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("llegando por un ticket, marca su deuda", async () => {
    await pantalla({ ticketId: "ticket-2" });
    expect(marcas().map((c) => c.checked)).toEqual([false, true]);
  });

  it("cobra una parte con doble toque: un solo pedido, con las marcadas y el monto; el recibo dice qué se pagó y lo que queda", async () => {
    const { cobrar } = await pantalla();
    await userEvent.click(page.getByRole("checkbox").nth(1));
    await userEvent.fill(importe(), "1500");
    await tocar(boton("Cobrar $ 1.500,00"), 2);
    await expect.element(page.getByText("Cobro registrado")).toBeVisible();
    expect(cobrar).toHaveBeenCalledTimes(1);
    expect(cobrar.mock.calls[0]?.[0]).toMatchObject({
      clienteId: "cliente-1",
      cajaId: "caja-1",
      cobros: [{ medioDePagoId: "m-efectivo", cuentaDeCobroId: null, monto: "1500.00" }],
      primero: ["cargo-1", "cargo-2"],
    });
    await expect.element(page.getByText("$ 500,00", { exact: true })).toBeVisible();
  });

  it("el efectivo de más es vuelto: se cobra lo que debe", async () => {
    const { cobrar } = await pantalla();
    await userEvent.fill(importe(), "2500");
    await expect.element(page.getByText("$ 500,00", { exact: true })).toBeVisible();
    await userEvent.click(boton("Cobrar $ 2.000,00"));
    await vi.waitFor(() => {
      expect(cobrar).toHaveBeenCalledTimes(1);
    });
    expect(cobrar.mock.calls[0]?.[0]).toMatchObject({ cobros: [{ monto: "2000.00" }] });
  });

  it("de más con un medio sin vuelto: lo dice y «Cobrar» queda apagado", async () => {
    await pantalla();
    await userEvent.selectOptions(page.getByRole("combobox", { name: "Medio" }), "m-transferencia");
    await userEvent.fill(importe(), "2000.01");
    await expect
      .element(page.getByText("No podés cobrar más de lo que debe: $ 2.000,00."))
      .toBeVisible();
    await expect.element(boton("Cobrar deuda")).toBeDisabled();
  });

  it("los avisos de otra sucursal y de saldo a favor, sin importes y sin trabar", async () => {
    await pantalla({
      hoja: { ...HOJA, hayDeudaEnOtraSucursal: true, tieneSaldoAFavor: true },
    });
    await expect
      .element(page.getByText("También tiene deuda en otra sucursal.", { exact: false }))
      .toBeVisible();
    await expect
      .element(page.getByText("Este cliente tiene saldo a favor.", { exact: false }))
      .toBeVisible();
    await userEvent.fill(importe(), "100");
    await expect.element(boton("Cobrar $ 100,00")).toBeEnabled();
  });

  it("sin deuda que se vea no hay formulario", async () => {
    await pantalla({
      hoja: {
        ...HOJA,
        deudas: [],
        total: { moneda: "ARS", monto: "0.00" },
        hayDeudaEnOtraSucursal: true,
      },
    });
    expect(page.getByRole("textbox").elements()).toEqual([]);
    expect(page.getByRole("button").elements()).toEqual([]);
  });

  it("si la deuda cambió, lo dice y vuelve a leer", async () => {
    await pantalla({
      cobrar: () => Promise.resolve({ ok: false, error: errorDeCodigo("VENTAS_DEUDA_CAMBIO") }),
    });
    await userEvent.fill(importe(), "100");
    await userEvent.click(boton("Cobrar $ 100,00"));
    await expect
      .element(page.getByText("Esa deuda cambió. Revisá y volvé a cobrar."))
      .toBeVisible();
    expect(router.refresh).toHaveBeenCalled();
  });

  it("sin permiso o sin caja «Cobrar» queda apagado y se dice", async () => {
    await pantalla({ puedeCobrar: false, motivo: "Falta un permiso" });
    await userEvent.fill(importe(), "100");
    await expect.element(boton("Cobrar $ 100,00")).toBeDisabled();
    await expect.element(page.getByText("Falta un permiso")).toBeVisible();
  });
});
