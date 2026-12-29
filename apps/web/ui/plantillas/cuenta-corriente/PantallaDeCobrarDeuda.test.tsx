import { afterEach, describe, expect, it, vi } from "vitest";
import { render, cleanup } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  errorDeCodigo,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { restaurarConexion, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { MedioParaCobrar } from "../cobrar/modelo-de-cobro";
import { textosDeCobrar } from "../cobrar/textos-de-cobrar";
import {
  PantallaDeCobrarDeuda,
  type DeudaCobrada,
  type ElCobro,
  type RecienCobrado,
} from "./PantallaDeCobrarDeuda.cliente";
import type { HojaDeCobrarDeuda, RepartoMostrado } from "./modelo-de-cobrar-deuda";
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
  tieneSaldoAFavorAplicable: false,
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
type Buscar = (pedido: unknown) => Promise<Respuesta<ElCobro>>;
const INTENTO = "empresa-1:cliente-1";
const GUARDADA = `pedernal:intento-de-cobro:${INTENTO}`;

/** El servidor de mentira de la vista previa: primero lo marcado y el resto en orden, como el de verdad. */
const repartir = (pedido: unknown): Promise<Respuesta<RepartoMostrado>> => {
  const { monto, primero = [] } = pedido as { monto: string; primero?: string[] };
  let falta = Math.round(Number(monto) * 100);
  const orden = [...primero, ...["cargo-1", "cargo-2"].filter((id) => !primero.includes(id))];
  const imputaciones = orden.flatMap((cargoId) => {
    const toma = Math.min(falta, 100000);
    falta -= toma;
    return toma === 0
      ? []
      : [{ cargoId, importe: { moneda: "ARS", monto: (toma / 100).toFixed(2) } }];
  });
  return Promise.resolve({ ok: true, dato: { imputaciones } });
};

async function pantalla(
  o: Partial<{
    hoja: HojaDeCobrarDeuda;
    puedeCobrar: boolean;
    motivo: string;
    ticketId: string;
    aplicar: string;
    cobrar: Cobrar;
    buscar: Buscar;
    reciente: (pedido: unknown) => Promise<Respuesta<RecienCobrado>>;
  }> = {},
) {
  const cobrar = vi.fn<Cobrar>(o.cobrar ?? (() => Promise.resolve({ ok: true, dato: COBRADA })));
  const buscar = vi.fn<Buscar>(
    o.buscar ?? (() => Promise.resolve({ ok: true, dato: { entro: false } })),
  );
  await render(
    <PantallaDeCobrarDeuda
      hoja={o.hoja ?? HOJA}
      textos={textosDeCobrarDeuda()}
      textosDeCobrar={textosDeCobrar()}
      puedeCobrar={o.puedeCobrar ?? true}
      motivoSinPermiso={o.motivo ?? null}
      cobrar={cobrar}
      previsualizar={repartir}
      buscarElCobro={buscar}
      cobroReciente={o.reciente ?? (() => Promise.resolve({ ok: true, dato: { cobro: null } }))}
      intentoDe={INTENTO}
      ticketId={o.ticketId}
      hrefDeAplicarSaldo={o.aplicar}
      nuevoId={() => `id-${String(++contador)}`}
      esperaEntreVerificacionesMs={10}
      esperaDeLaVistaPreviaMs={0}
    />,
  );
  return { cobrar, buscar };
}

const importe = () => page.getByRole("textbox", { name: "Importe" }).first();
const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });
const marcas = () => page.getByRole("checkbox").elements() as HTMLInputElement[];

describe("PantallaDeCobrarDeuda", () => {
  afterEach(() => {
    restaurarConexion();
    router.refresh.mockClear();
    localStorage.clear();
  });

  it("arranca con la más antigua marcada, o con la del ticket por el que se llegó", async () => {
    await pantalla();
    expect(marcas().map((c) => c.checked)).toEqual([true, false]);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("con saldo a favor ofrece aplicarlo solo a quien puede; sin saldo no lo ofrece", async () => {
    const enlace = () => page.getByRole("link", { name: "Aplicar saldo a favor" });
    const conSaldo = { ...HOJA, tieneSaldoAFavor: true, tieneSaldoAFavorAplicable: true };
    await pantalla({ hoja: conSaldo, aplicar: "/aplicar" });
    await expect
      .element(page.getByText("Este cliente tiene saldo a favor.", { exact: true }))
      .toBeVisible();
    await expect.element(enlace()).toHaveAttribute("href", "/aplicar");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await cleanup();
    await pantalla({ hoja: conSaldo });
    expect(enlace().elements()).toHaveLength(0);
    await cleanup();
    // El saldo está en otra sucursal: no se ofrece aplicarlo desde acá.
    await pantalla({ hoja: { ...HOJA, tieneSaldoAFavor: true }, aplicar: "/aplicar" });
    expect(enlace().elements()).toHaveLength(0);
    await cleanup();
    await pantalla({ aplicar: "/aplicar" });
    expect(enlace().elements()).toHaveLength(0);
  });

  it("llegando por un ticket, marca su deuda", async () => {
    await pantalla({ ticketId: "ticket-2" });
    expect(marcas().map((c) => c.checked)).toEqual([false, true]);
  });

  it("cobra una parte con doble toque: un solo pedido, con las marcadas y el monto; el recibo dice qué se pagó y lo que queda", async () => {
    const { cobrar } = await pantalla();
    await userEvent.click(page.getByRole("checkbox").nth(1));
    await userEvent.fill(importe(), "1500");
    await userEvent.dblClick(boton("Cobrar $ 1.500,00"));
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

  it("antes de confirmar muestra cuánto va a cada deuda, y el pedido lleva eso mismo", async () => {
    const { cobrar } = await pantalla();
    await userEvent.click(page.getByRole("checkbox").nth(0));
    await userEvent.click(page.getByRole("checkbox").nth(1));
    await userEvent.fill(importe(), "1500");
    await expect.element(page.getByText("Cómo se reparte")).toBeVisible();
    const filas = () =>
      page
        .getByRole("row")
        .elements()
        .slice(1)
        .map((f) => f.textContent);
    expect(filas()[0]).toContain("1042");
    expect(filas()[1]).toContain("1041");
    expect(filas()[1]).toContain("500,00");
    await userEvent.click(boton("Cobrar $ 1.500,00"));
    await vi.waitFor(() => {
      expect(cobrar).toHaveBeenCalledTimes(1);
    });
    expect(cobrar.mock.calls[0]?.[0]).toMatchObject({
      primero: ["cargo-2"],
      esperado: [
        { cargoId: "cargo-2", monto: "1000.00" },
        { cargoId: "cargo-1", monto: "500.00" },
      ],
    });
  });

  const ENTRO: ElCobro = {
    entro: true,
    total: { moneda: "ARS", monto: "100.00" },
    fecha: "2026-12-02",
    imputaciones: [
      {
        cargoId: "cargo-1",
        documento: { tipo: "TICKET", numero: 1041, esDelSalon: true },
        fecha: "2026-12-02",
        importe: { moneda: "ARS", monto: "100.00" },
      },
    ],
  };

  it("se cortó la red y el cobro había entrado: lo muestra y no deja cobrar otra vez", async () => {
    const { cobrar, buscar } = await pantalla({
      cobrar: () => Promise.reject(new Error("red cortada")),
      buscar: () => Promise.resolve({ ok: true, dato: ENTRO }),
    });
    await userEvent.fill(importe(), "100");
    await userEvent.click(boton("Cobrar $ 100,00"));
    await expect.element(page.getByText("Cobro registrado")).toBeVisible();
    expect(cobrar).toHaveBeenCalledTimes(1);
    expect(buscar).toHaveBeenCalledTimes(1);
    expect(page.getByRole("button").elements()).toEqual([]);
    expect(localStorage.getItem(GUARDADA)).toBeNull();
  });

  it("se cortó la red y no había entrado: recién entonces se puede cobrar, con la misma clave aunque cambie lo marcado", async () => {
    let veces = 0;
    const { cobrar, buscar } = await pantalla({
      cobrar: () =>
        ++veces === 1
          ? Promise.reject(new Error("red cortada"))
          : Promise.resolve({ ok: true, dato: COBRADA }),
    });
    await userEvent.fill(importe(), "100");
    await userEvent.click(boton("Cobrar $ 100,00"));
    await vi.waitFor(() => {
      expect(buscar).toHaveBeenCalledTimes(1);
    });
    await expect
      .element(
        page.getByText(
          "Todavía no figura el cobro. Volvé a tocar “Cobrar”: si el anterior entró, no se cobra dos veces.",
        ),
      )
      .toBeVisible();
    await expect.element(boton("Cobrar $ 100,00")).toBeEnabled();
    await userEvent.click(page.getByRole("checkbox").nth(1));
    await userEvent.click(boton("Cobrar $ 100,00"));
    await expect.element(page.getByText("Cobro registrado")).toBeVisible();
    const claves = cobrar.mock.calls.map(
      (c) => (c[0] as { claveIdempotencia: string }).claveIdempotencia,
    );
    expect(claves).toHaveLength(2);
    expect(claves[0]).toBe(claves[1]);
  });

  it("al volver a abrir con un intento sin respuesta, primero pregunta y mientras tanto no cobra", async () => {
    localStorage.setItem(GUARDADA, "clave-pendiente");
    let responder: (r: Respuesta<ElCobro>) => void = () => undefined;
    const { cobrar, buscar } = await pantalla({
      buscar: () =>
        new Promise<Respuesta<ElCobro>>((r) => {
          responder = r;
        }),
    });
    await expect.element(boton("Cobrar deuda")).toBeDisabled();
    await expect.element(importe()).toBeDisabled();
    expect(buscar).toHaveBeenCalledWith({
      claveIdempotencia: "clave-pendiente",
      clienteId: "cliente-1",
    });
    responder({ ok: true, dato: ENTRO });
    await expect.element(page.getByText("Cobro registrado")).toBeVisible();
    expect(cobrar).not.toHaveBeenCalled();
  });

  it("si la clave ya había entrado con otro contenido, el rechazo muestra el cobro que entró", async () => {
    await pantalla({
      cobrar: () =>
        Promise.resolve({ ok: false, error: errorDeCodigo("CAJA_ACCION_NO_PERMITIDA") }),
      buscar: () => Promise.resolve({ ok: true, dato: ENTRO }),
    });
    await userEvent.fill(importe(), "100");
    await userEvent.click(boton("Cobrar $ 100,00"));
    await expect.element(page.getByText("Cobro registrado")).toBeVisible();
  });

  const hace = (minutos: number) => () =>
    Promise.resolve({
      ok: true as const,
      dato: { cobro: { importe: { moneda: "ARS", monto: "300.00" }, minutos } },
    });

  for (const [minutos, cuando] of [
    [0, "recién"],
    [1, "hace 1 minuto"],
    [2, "hace 2 minutos"],
  ] as const) {
    it(`cobro de hace ${String(minutos)} minutos: avisa «${cuando}» y «No, volver» no cobra`, async () => {
      const { cobrar } = await pantalla({ reciente: hace(minutos) });
      await userEvent.fill(importe(), "100");
      await userEvent.click(boton("Cobrar $ 100,00"));
      await expect
        .element(
          page.getByText(
            `A Hotel Patagonia S.A. ya se le cobró $ 300,00 ${cuando}. ¿Es otro pago?`,
          ),
        )
        .toBeVisible();
      await expect.element(importe()).toBeDisabled();
      // En el aviso solo quedan sus dos botones.
      expect(page.getByRole("button", { name: /^Cobrar \$/ }).elements()).toEqual([]);
      expect(page.getByRole("link", { name: "Cancelar" }).elements()).toEqual([]);
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      await userEvent.click(boton("No, volver"));
      await expect.element(importe()).toBeEnabled();
      expect(cobrar).not.toHaveBeenCalled();
      await expect.element(boton("Cobrar $ 100,00")).toHaveFocus();
    });
  }

  it("«Sí, cobrar» cobra una sola vez lo que se veía; si no se pudo preguntar, cobra igual", async () => {
    const { cobrar } = await pantalla({ reciente: hace(3) });
    await userEvent.fill(importe(), "100");
    await userEvent.click(boton("Cobrar $ 100,00"));
    await userEvent.dblClick(boton("Sí, cobrar"));
    await expect.element(page.getByText("Cobro registrado")).toBeVisible();
    expect(cobrar).toHaveBeenCalledTimes(1);
  });

  it("si no se pudo preguntar por un cobro reciente, cobra igual", async () => {
    const { cobrar } = await pantalla({ reciente: () => Promise.reject(new Error("sin red")) });
    await userEvent.fill(importe(), "100");
    await userEvent.click(boton("Cobrar $ 100,00"));
    await expect.element(page.getByText("Cobro registrado")).toBeVisible();
    expect(cobrar).toHaveBeenCalledTimes(1);
  });

  it("tras un corte, si el pedido llega tarde, «Cobrar» no pregunta «¿Es otro pago?» y usa la misma clave", async () => {
    let veces = 0;
    let llego = false;
    const { cobrar } = await pantalla({
      cobrar: () => {
        if (++veces === 1) return Promise.reject(new Error("red cortada"));
        return Promise.resolve({ ok: true, dato: { ...COBRADA, yaExistia: true } });
      },
      // Antes del primer envío no hay cobros recientes; cuando el pedido cortado llega, sí lo habría.
      reciente: () =>
        Promise.resolve({
          ok: true,
          dato: {
            cobro: llego ? { importe: { moneda: "ARS", monto: "100.00" }, minutos: 0 } : null,
          },
        }),
    });
    await userEvent.fill(importe(), "100");
    await userEvent.click(boton("Cobrar $ 100,00"));
    await expect
      .element(page.getByText("Todavía no figura el cobro.", { exact: false }))
      .toBeVisible();
    await expect.element(boton("Cobrar $ 100,00")).toHaveFocus();
    llego = true;
    await userEvent.click(boton("Cobrar $ 100,00"));
    await expect.element(page.getByText("Cobro registrado")).toBeVisible();
    expect(page.getByText("¿Es otro pago?", { exact: false }).elements()).toEqual([]);
    const claves = cobrar.mock.calls.map(
      (c) => (c[0] as { claveIdempotencia: string }).claveIdempotencia,
    );
    expect(claves).toHaveLength(2);
    expect(claves[0]).toBe(claves[1]);
  });
});
