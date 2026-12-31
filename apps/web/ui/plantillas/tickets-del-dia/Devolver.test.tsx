import { AvisoDeNotaPendiente } from "./AvisoDeNotaPendiente";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { pasarLaEsperaDelAviso, sostenerEnter } from "../../pruebas/tecla-sostenida";
import {
  errorDeCodigo,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import {
  restaurarConexion,
  simularConexion,
  tocar,
  violacionesDeAccesibilidad,
} from "../../pruebas/ayudas";
import { textosDeCobrar } from "../cobrar/textos-de-cobrar";
import { ProveedorDelPermisoDeDevolver } from "../../patrones/PermisoDeDevolver.cliente";
import { FichaDelTicket } from "./FichaDelTicket.cliente";
import type { DevolucionAnulada, DevolucionHecha, HojaDeDevolver } from "./modelo-de-devolver";
import type { FichaDelTicketParaLaPantalla } from "./modelo-de-tickets-del-dia";
import { textosDeTicketsDelDia } from "./textos-de-tickets-del-dia";

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => {
  router.push.mockReset();
  router.refresh.mockReset();
});
afterEach(() => {
  restaurarConexion();
  vi.restoreAllMocks();
});

const monto = (m: string) => ({ moneda: "ARS", monto: m });
const UUID = "0b0b0b0b-1111-4222-8333-444444444444";
const COBRANZA = "0b0b0b0b-1111-4222-8333-4444444444b1";
const MEDIO_EFECTIVO = "0b0b0b0b-1111-4222-8333-4444444444e1";
const MEDIO_TRANSFERENCIA = "0b0b0b0b-1111-4222-8333-4444444444e2";
const MEDIO_TARJETA = "0b0b0b0b-1111-4222-8333-4444444444e3";
const CUENTA = "0b0b0b0b-1111-4222-8333-4444444444f1";
const DEVOLUCION = "0b0b0b0b-1111-4222-8333-4444444444d1";
const GENERICO = { ok: false, error: errorDeCodigo("CAJA_ACCION_NO_PERMITIDA") } as const;

const FICHA: FichaDelTicketParaLaPantalla = {
  ticketId: UUID,
  numero: 14,
  numeroDeCorreccion: 0,
  estado: "COBRADO",
  fechaNegocio: "2026-11-17",
  ejemplarVigenteId: "ejemplar-1",
  totalOriginal: monto("10000.00"),
  totalVigente: monto("10000.00"),
  emitidoPor: "gerente@ejemplo.com",
  emitidoEn: "2026-11-18T00:14:00.000Z",
  facturado: false,
  renglones: [],
  caja: { id: "c-1", nombre: "Caja 1" },
  cobranzaId: COBRANZA,
  cobros: [
    { orden: 1, medioTipo: "EFECTIVO", cuentaDeCobro: null, importe: monto("6000.00") },
    {
      orden: 2,
      medioTipo: "TRANSFERENCIA",
      cuentaDeCobro: { id: CUENTA, nombre: "Banco Río" },
      importe: monto("4000.00"),
    },
  ],
  anulacion: null,
  imprimible: true,
  deLaMesa: null,
};

const HOJA: HojaDeDevolver = {
  cobranzaId: COBRANZA,
  medios: [
    { medioDePagoId: MEDIO_EFECTIVO, medioTipo: "EFECTIVO", medioNombre: null, cuentas: [] },
    {
      medioDePagoId: MEDIO_TRANSFERENCIA,
      medioTipo: "TRANSFERENCIA",
      medioNombre: null,
      cuentas: [{ cuentaDeCobroId: CUENTA, nombre: "Banco Río" }],
    },
    { medioDePagoId: MEDIO_TARJETA, medioTipo: "TARJETA_DEBITO", medioNombre: null, cuentas: [] },
  ],
  resto: null,
  caja: null,
  lineas: [
    {
      medioDePagoId: MEDIO_EFECTIVO,
      cuentaDeCobroId: null,
      medioTipo: "EFECTIVO",
      medioNombre: null,
      cuentaNombre: null,
      cobrado: monto("6000.00"),
    },
    {
      medioDePagoId: MEDIO_TRANSFERENCIA,
      cuentaDeCobroId: CUENTA,
      medioTipo: "TRANSFERENCIA",
      medioNombre: null,
      cuentaNombre: "Banco Río",
      cobrado: monto("4000.00"),
    },
  ],
  yaDevuelto: monto("0.00"),
  quedaPorDevolver: monto("10000.00"),
  devoluciones: [],
};

const HECHA: Respuesta<DevolucionHecha> = {
  ok: true,
  dato: {
    devolucionId: DEVOLUCION,
    quedaPorDevolver: monto("7000.00"),
    yaExistia: false,
  },
};
const ANULADA: Respuesta<DevolucionAnulada> = {
  ok: true,
  dato: { quedaPorDevolver: monto("10000.00"), yaExistia: false },
};

type Devolver = (pedido: unknown) => Promise<Respuesta<DevolucionHecha>>;
type Anular = (pedido: unknown) => Promise<Respuesta<DevolucionAnulada>>;

function armar(
  hoja: HojaDeDevolver | null,
  opciones: Readonly<{ devolver?: Devolver; anular?: Anular; ofreceSinNota?: boolean }> = {},
) {
  const devolver = vi.fn<Devolver>(opciones.devolver ?? (() => Promise.resolve(HECHA)));
  const anularDevolucion = vi.fn<Anular>(opciones.anular ?? (() => Promise.resolve(ANULADA)));
  const elemento = (fi: FichaDelTicketParaLaPantalla, h: HojaDeDevolver | null = hoja) => (
    <FichaDelTicket
      ficha={fi}
      textos={textosDeTicketsDelDia()}
      textosDeCobrar={textosDeCobrar()}
      anular={() => Promise.resolve(GENERICO)}
      imprimir={() => Promise.resolve(GENERICO)}
      hojaDeDevolver={h}
      ofreceSinNota={opciones.ofreceSinNota}
      devolver={devolver}
      anularDevolucion={anularDevolucion}
      esperaEntreVerificacionesMs={10}
    />
  );
  return { devolver, anularDevolucion, elemento };
}

const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });

describe("«Devolver» en la ficha del ticket", () => {
  it("se ofrece solo en un ticket cobrado con la hoja leída; anulado, por cobrar o sin la hoja no aparece", async () => {
    const a = armar(HOJA);
    const { rerender } = await render(a.elemento(FICHA));
    await expect.element(boton("Devolver")).toBeVisible();
    await rerender(a.elemento({ ...FICHA, estado: "ANULADO", imprimible: false }));
    expect(page.getByRole("button", { name: "Devolver", exact: true }).elements()).toHaveLength(0);
    await rerender(a.elemento(FICHA, null));
    expect(page.getByRole("button", { name: "Devolver", exact: true }).elements()).toHaveLength(0);
  });

  it("la hoja ofrece un importe por medio cobrado (con lo cobrado), el motivo y «Cancelar» antes que «Devolver»; es accesible", async () => {
    await render(armar(HOJA).elemento(FICHA));
    await userEvent.click(boton("Devolver"));
    const hoja = page.getByRole("dialog");
    await expect.element(hoja).toBeVisible();
    await expect.element(hoja.getByRole("textbox", { name: "Efectivo" })).toBeVisible();
    await expect
      .element(hoja.getByRole("textbox", { name: "Transferencia · Banco Río" }))
      .toBeVisible();
    await expect.element(hoja.getByRole("textbox", { name: "Motivo" })).toBeVisible();
    await expect
      .element(hoja.getByText("La devolución no devuelve el producto al stock."))
      .toBeVisible();
    const nombres = hoja
      .getByRole("button")
      .elements()
      .map((b) => b.textContent);
    expect(nombres.indexOf("Cancelar")).toBeLessThan(nombres.indexOf("Devolver"));
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin ningún importe no manda nada; con importe y sin motivo pide el motivo; en cero no se manda", async () => {
    const { devolver, elemento } = armar(HOJA);
    await render(elemento(FICHA));
    await userEvent.click(boton("Devolver"));
    const hoja = page.getByRole("dialog");
    await userEvent.click(hoja.getByRole("button", { name: "Devolver", exact: true }));
    expect(devolver).not.toHaveBeenCalled();
    await userEvent.fill(hoja.getByRole("textbox", { name: "Efectivo" }), "0");
    await userEvent.click(hoja.getByRole("button", { name: "Devolver", exact: true }));
    expect(devolver).not.toHaveBeenCalled();
    await userEvent.fill(hoja.getByRole("textbox", { name: "Efectivo" }), "7000");
    await userEvent.click(hoja.getByRole("button", { name: "Devolver", exact: true }));
    await expect.element(page.getByText("Escribí el motivo")).toBeVisible();
    expect(devolver).not.toHaveBeenCalled();
  });

  it("la caja quedaría en negativo: avisa, «Corregir» no cierra la hoja y «Registrar igual» reenvía confirmando", async () => {
    const aviso: Respuesta<DevolucionHecha> = {
      ok: false,
      error: {
        codigo: "CAJA_EFECTIVO_NEGATIVO_AVISA",
        clave: "caja.error.efectivo_negativo_avisa",
        presentacion: "AVISO",
        parametros: { saldo: "-1000.00" },
      },
    };
    const confirma = (p: unknown) =>
      (p as { confirmaEfectivoNegativo?: boolean }).confirmaEfectivoNegativo === true;
    const { devolver, elemento } = armar(HOJA, {
      devolver: (p) => Promise.resolve(confirma(p) ? HECHA : aviso),
    });
    await render(elemento(FICHA));
    await userEvent.click(boton("Devolver"));
    const hoja = page.getByRole("dialog");
    await userEvent.fill(hoja.getByRole("textbox", { name: "Efectivo" }), "6000");
    await userEvent.fill(hoja.getByRole("textbox", { name: "Motivo" }), "Cobro de más");
    await userEvent.click(hoja.getByRole("button", { name: "Devolver", exact: true }));
    await expect.element(hoja.getByText(/La caja va a quedar en .* en efectivo/)).toBeVisible();
    await pasarLaEsperaDelAviso();
    await userEvent.click(hoja.getByRole("button", { name: "Corregir", exact: true }));
    await expect.element(hoja.getByRole("textbox", { name: "Efectivo" })).toHaveValue("6.000,00");
    await userEvent.click(hoja.getByRole("button", { name: "Devolver", exact: true }));
    await pasarLaEsperaDelAviso();
    await userEvent.click(hoja.getByRole("button", { name: "Registrar igual", exact: true }));
    await vi.waitFor(() => {
      expect(router.refresh).toHaveBeenCalledTimes(1);
    });
    expect(devolver.mock.calls.map(([p]) => confirma(p))).toEqual([false, false, true]);
  });

  it("la caja quedaría en negativo: un Enter sostenido sobre «Devolver» avisa y no confirma", async () => {
    const aviso: Respuesta<DevolucionHecha> = {
      ok: false,
      error: {
        codigo: "CAJA_EFECTIVO_NEGATIVO_AVISA",
        clave: "caja.error.efectivo_negativo_avisa",
        presentacion: "AVISO",
        parametros: { saldo: "-1000.00" },
      },
    };
    const confirma = (p: unknown) =>
      (p as { confirmaEfectivoNegativo?: boolean }).confirmaEfectivoNegativo === true;
    const { devolver, elemento } = armar(HOJA, {
      devolver: (p) => Promise.resolve(confirma(p) ? HECHA : aviso),
    });
    await render(elemento(FICHA));
    await userEvent.click(boton("Devolver"));
    const hoja = page.getByRole("dialog");
    await userEvent.fill(hoja.getByRole("textbox", { name: "Efectivo" }), "6000");
    await userEvent.fill(hoja.getByRole("textbox", { name: "Motivo" }), "Cobro de más");
    (hoja.getByRole("button", { name: "Devolver", exact: true }).element() as HTMLElement).focus();
    await sostenerEnter();
    await expect.element(hoja.getByText(/La caja va a quedar en .* en efectivo/)).toBeVisible();
    expect(devolver.mock.calls.map(([p]) => confirma(p))).toEqual([false]);
  });

  it("manda solo los medios con importe, con el motivo, y devuelto cierra la hoja y vuelve a leer la ficha", async () => {
    const { devolver, elemento } = armar(HOJA);
    await render(elemento(FICHA));
    await userEvent.click(boton("Devolver"));
    const hoja = page.getByRole("dialog");
    await userEvent.fill(hoja.getByRole("textbox", { name: "Transferencia · Banco Río" }), "4000");
    await userEvent.fill(hoja.getByRole("textbox", { name: "Motivo" }), "Cobro de más");
    await userEvent.click(hoja.getByRole("button", { name: "Devolver", exact: true }));
    await vi.waitFor(() => {
      expect(router.refresh).toHaveBeenCalledTimes(1);
    });
    expect(devolver).toHaveBeenCalledTimes(1);
    expect(devolver).toHaveBeenCalledWith(
      expect.objectContaining({
        cobranzaId: COBRANZA,
        lineas: [
          { medioDePagoId: MEDIO_TRANSFERENCIA, cuentaDeCobroId: CUENTA, importe: "4000.00" },
        ],
        motivo: "Cobro de más",
        claveIdempotencia: expect.any(String) as string,
      }),
    );
    expect(page.getByRole("dialog").elements()).toHaveLength(0);
  });

  it("la ficha dice «Nota de crédito pendiente» solo cuando el servidor lo marca (DEC-CAJ-179)", async () => {
    const pantalla = await render(armar(HOJA).elemento(FICHA));
    expect(page.getByText("Nota de crédito pendiente").elements()).toHaveLength(0);
    await pantalla.unmount();
    await render(armar(HOJA).elemento({ ...FICHA, notaDeCreditoPendiente: true }));
    await expect.element(page.getByText("Nota de crédito pendiente")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("el aviso de la nota pendiente lleva al comprobante solo si la página da el enlace", async () => {
    const sin = await render(<AvisoDeNotaPendiente texto="Nota de crédito pendiente" />);
    expect(page.getByRole("link").elements()).toHaveLength(0);
    await sin.unmount();
    await render(
      <AvisoDeNotaPendiente
        texto="Nota de crédito pendiente"
        enlace={{ href: "/facturacion/comprobantes/c-1", texto: "Comprobante" }}
      />,
    );
    await expect
      .element(page.getByRole("link", { name: "Comprobante" }))
      .toHaveAttribute("href", "/facturacion/comprobantes/c-1");
  });

  it("C2: sin el permiso la casilla «Devolver sin nota de crédito» no está; con el permiso aparece desmarcada y sin marcar el pedido no la lleva; es accesible", async () => {
    const sin = armar(HOJA);
    const pantalla = await render(sin.elemento(FICHA));
    await userEvent.click(boton("Devolver"));
    expect(page.getByRole("checkbox").elements()).toHaveLength(0);
    await pantalla.unmount();

    const con = armar(HOJA, { ofreceSinNota: true });
    await render(con.elemento(FICHA));
    await userEvent.click(boton("Devolver"));
    const hoja = page.getByRole("dialog");
    await expect
      .element(hoja.getByRole("checkbox", { name: "Devolver sin nota de crédito" }))
      .not.toBeChecked();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.fill(hoja.getByRole("textbox", { name: "Efectivo" }), "100");
    await userEvent.fill(hoja.getByRole("textbox", { name: "Motivo" }), "Error");
    await userEvent.click(hoja.getByRole("button", { name: "Devolver", exact: true }));
    await vi.waitFor(() => {
      expect(con.devolver).toHaveBeenCalledTimes(1);
    });
    expect(Object.keys(con.devolver.mock.calls[0]?.[0] as object)).not.toContain(
      "sinNotaDeCredito",
    );
  });

  it("C2: rechazada sin marcar, se marca y se reenvía: lleva la marca y OTRA clave; el doble toque es un solo envío", async () => {
    let entregar: (r: Respuesta<DevolucionHecha>) => void = () => undefined;
    const { devolver, elemento } = armar(HOJA, { ofreceSinNota: true });
    devolver.mockImplementationOnce(() => Promise.resolve(GENERICO as Respuesta<DevolucionHecha>));
    devolver.mockImplementationOnce(
      () =>
        new Promise((resolver) => {
          entregar = resolver;
        }),
    );
    await render(elemento(FICHA));
    await userEvent.click(boton("Devolver"));
    const hoja = page.getByRole("dialog");
    await userEvent.fill(hoja.getByRole("textbox", { name: "Efectivo" }), "100");
    await userEvent.fill(hoja.getByRole("textbox", { name: "Motivo" }), "Error");
    const enviar = hoja.getByRole("button", { name: "Devolver", exact: true });
    await userEvent.click(enviar);
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await userEvent.click(hoja.getByRole("checkbox", { name: "Devolver sin nota de crédito" }));
    tocar(enviar);
    tocar(enviar);
    await vi.waitFor(() => {
      expect(devolver).toHaveBeenCalledTimes(2);
    });
    entregar(HECHA);
    await vi.waitFor(() => {
      expect(page.getByRole("dialog").elements()).toHaveLength(0);
    });
    const [primero, segundo] = devolver.mock.calls.map((c) => c[0] as Record<string, unknown>);
    expect(segundo?.["sinNotaDeCredito"]).toBe(true);
    expect(segundo?.["claveIdempotencia"]).not.toBe(primero?.["claveIdempotencia"]);
    expect(devolver).toHaveBeenCalledTimes(2);
  });

  it("VFCP-10: «Agregar otro medio» ofrece cualquier medio activo; manda ese par con su importe junto a los del cobro y lo puede quitar", async () => {
    const { devolver, elemento } = armar(HOJA);
    await render(elemento(FICHA));
    await userEvent.click(boton("Devolver"));
    const hoja = page.getByRole("dialog");
    await userEvent.click(hoja.getByRole("button", { name: "Agregar otro medio", exact: true }));
    // Una línea sumada y quitada no se manda.
    await userEvent.click(hoja.getByRole("button", { name: "Quitar", exact: true }));
    expect(hoja.getByRole("combobox", { name: "Medio" }).elements()).toHaveLength(0);
    await userEvent.click(hoja.getByRole("button", { name: "Agregar otro medio", exact: true }));
    await userEvent.selectOptions(
      hoja.getByRole("combobox", { name: "Medio" }),
      "Tarjeta de débito",
    );
    await userEvent.fill(hoja.getByRole("textbox", { name: "Importe" }), "2500");
    await userEvent.fill(hoja.getByRole("textbox", { name: "Motivo" }), "No alcanzaba el efectivo");
    await userEvent.click(hoja.getByRole("button", { name: "Devolver", exact: true }));
    await vi.waitFor(() => {
      expect(devolver).toHaveBeenCalledTimes(1);
    });
    expect(devolver).toHaveBeenCalledWith(
      expect.objectContaining({
        lineas: [{ medioDePagoId: MEDIO_TARJETA, cuentaDeCobroId: null, importe: "2500.00" }],
        motivo: "No alcanzaba el efectivo",
      }),
    );
  });

  it("VFCP-10: un medio con cuentas ofrece las cuentas que mandó el servidor; una línea sin importe no se manda", async () => {
    const { devolver, elemento } = armar(HOJA);
    await render(elemento(FICHA));
    await userEvent.click(boton("Devolver"));
    const hoja = page.getByRole("dialog");
    await userEvent.click(hoja.getByRole("button", { name: "Agregar otro medio", exact: true }));
    expect(hoja.getByRole("combobox", { name: "Cuenta de cobro" }).elements()).toHaveLength(0);
    await userEvent.selectOptions(hoja.getByRole("combobox", { name: "Medio" }), "Transferencia");
    await expect.element(hoja.getByRole("combobox", { name: "Cuenta de cobro" })).toBeVisible();
    expect(hoja.getByRole("combobox", { name: "Cuenta de cobro" }).element().textContent).toContain(
      "Banco Río",
    );
    await userEvent.fill(hoja.getByRole("textbox", { name: "Motivo" }), "Otro");
    await userEvent.click(hoja.getByRole("button", { name: "Devolver", exact: true }));
    expect(devolver).not.toHaveBeenCalled();
  });

  it("REPETICIÓN: el doble toque manda UNA sola devolución; con el servidor lento y dos toques seguidos sigue siendo una", async () => {
    let entregar: (r: Respuesta<DevolucionHecha>) => void = () => undefined;
    const { devolver, elemento } = armar(HOJA, {
      devolver: () =>
        new Promise((resolver) => {
          entregar = resolver;
        }),
    });
    await render(elemento(FICHA));
    await userEvent.click(boton("Devolver"));
    const hoja = page.getByRole("dialog");
    await userEvent.fill(hoja.getByRole("textbox", { name: "Efectivo" }), "1000");
    await userEvent.fill(hoja.getByRole("textbox", { name: "Motivo" }), "Cobro de más");
    // El botón se resuelve UNA vez y se toca dos veces en el mismo instante, sin esperas de Playwright. Antes el segundo toque volvía a buscar el botón por su nombre «Devolver»: al
    // primer toque pasa a «Enviando…», y con la máquina lenta (CI) el buscador esperaba un botón que ya no existía hasta agotar los 15 s (TestTimeoutError); con la máquina rápida el
    // segundo toque llegaba antes del cambio y la prueba pasaba. El resultado dependía de la velocidad, no del código.
    const enviar = hoja
      .getByRole("button", { name: "Devolver", exact: true })
      .element() as HTMLElement;
    enviar.click();
    enviar.click();
    entregar(HECHA);
    await vi.waitFor(() => {
      expect(router.refresh).toHaveBeenCalledTimes(1);
    });
    expect(devolver).toHaveBeenCalledTimes(1);
  });

  it("un rechazo (p. ej. se pasa de lo cobrado) muestra el genérico adentro de la hoja, que sigue abierta, y relee la ficha", async () => {
    const { elemento } = armar(HOJA, { devolver: () => Promise.resolve(GENERICO) });
    await render(elemento(FICHA));
    await userEvent.click(boton("Devolver"));
    const hoja = page.getByRole("dialog");
    await userEvent.fill(hoja.getByRole("textbox", { name: "Efectivo" }), "99999");
    await userEvent.fill(hoja.getByRole("textbox", { name: "Motivo" }), "Prueba");
    await userEvent.click(hoja.getByRole("button", { name: "Devolver", exact: true }));
    await expect.element(hoja.getByText("Esta acción no está permitida")).toBeVisible();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("al pasar el tope dice cuánto se puede devolver y por qué, con los importes como plata", async () => {
    const tope: Respuesta<never> = {
      ok: false,
      error: {
        codigo: "CAJA_DEVOLUCION_SUPERA_EL_TOPE",
        clave: "caja.error.devolucion_supera_el_tope",
        presentacion: "AVISO",
        parametros: {
          importe: "300.00",
          cobrado: "1000.00",
          devuelto: "200.00",
          afavor: "500.00",
        },
      },
    };
    const { elemento } = armar(HOJA, { devolver: () => Promise.resolve(tope) });
    await render(elemento(FICHA));
    await userEvent.click(boton("Devolver"));
    const hoja = page.getByRole("dialog");
    await userEvent.fill(hoja.getByRole("textbox", { name: "Efectivo" }), "400");
    await userEvent.fill(hoja.getByRole("textbox", { name: "Motivo" }), "Prueba");
    await userEvent.click(hoja.getByRole("button", { name: "Devolver", exact: true }));
    await expect
      .element(
        hoja.getByText(
          "Se puede devolver hasta $ 300,00. De este ticket se cobraron $ 1.000,00, ya se devolvieron $ 200,00 y $ 500,00 quedaron a favor del cliente.",
        ),
      )
      .toBeVisible();
    // «$» y la cifra no se parten en dos renglones (dictamen de Diseño): el espacio entre ellos no corta.
    expect(hoja.element().textContent).toContain("hasta $\u00a0300,00");
    expect(hoja.element().textContent).toContain("se cobraron $\u00a01.000,00");
  });

  it("«Cancelar» y Escape cierran la hoja sin mandar nada", async () => {
    const { devolver, elemento } = armar(HOJA);
    await render(elemento(FICHA));
    await userEvent.click(boton("Devolver"));
    await userEvent.click(
      page.getByRole("dialog").getByRole("button", { name: "Cancelar", exact: true }),
    );
    expect(page.getByRole("dialog").elements()).toHaveLength(0);
    await userEvent.click(boton("Devolver"));
    await userEvent.keyboard("{Escape}");
    expect(page.getByRole("dialog").elements()).toHaveLength(0);
    expect(devolver).not.toHaveBeenCalled();
  });
});

describe("las devoluciones hechas y «Anular»", () => {
  const CON_DEVOLUCIONES: HojaDeDevolver = {
    ...HOJA,
    yaDevuelto: monto("7000.00"),
    quedaPorDevolver: monto("3000.00"),
    devoluciones: [
      {
        devolucionId: DEVOLUCION,
        importe: monto("7000.00"),
        motivo: "Cobro de más",
        registradaEn: "2026-11-18T01:00:00.000Z",
        registradaPor: "gerente@ejemplo.com",
        anulada: false,
        porMedio: [
          {
            medioTipo: "EFECTIVO",
            medioNombre: null,
            cuentaNombre: null,
            importe: monto("5000.00"),
          },
          {
            medioTipo: "TRANSFERENCIA",
            medioNombre: "Banco cooperativo de la provincia",
            cuentaNombre: "Cuenta corriente en pesos",
            importe: monto("2000.00"),
          },
        ],
      },
      {
        devolucionId: "0b0b0b0b-1111-4222-8333-4444444444d2",
        importe: monto("500.00"),
        motivo: "Error",
        registradaEn: "2026-11-18T00:30:00.000Z",
        registradaPor: null,
        anulada: true,
        porMedio: [
          {
            medioTipo: "EFECTIVO",
            medioNombre: null,
            cuentaNombre: null,
            importe: monto("500.00"),
          },
        ],
      },
    ],
  };

  it("la sección «Devoluciones» lista cada una con su importe, motivo y quién; la anulada dice «Anulado» y no ofrece «Anular»", async () => {
    await render(armar(CON_DEVOLUCIONES).elemento(FICHA));
    await expect.element(page.getByRole("heading", { name: "Devoluciones" })).toBeVisible();
    const filas = document.querySelectorAll("[data-devolucion]");
    expect(filas).toHaveLength(2);
    expect(filas[0]?.textContent).toContain("Cobro de más");
    expect(filas[0]?.textContent).toContain("gerente@ejemplo.com");
    expect(filas[1]?.textContent).toContain("Anulado");
    expect(filas[1]?.querySelectorAll("button")).toHaveLength(0);
  });

  it("cada devolución dice por qué medio salió: con uno su nombre, con varios un renglón con su importe; también la anulada", async () => {
    await render(armar(CON_DEVOLUCIONES).elemento(FICHA));
    await expect.element(page.getByRole("heading", { name: "Devoluciones" })).toBeVisible();
    const medios = [...document.querySelectorAll("[data-devolucion]")].map((fila) =>
      [...fila.querySelectorAll("[data-medio-de-la-devolucion]")].map((l) =>
        (l.textContent ?? "").replace(/\s/g, " "),
      ),
    );
    expect(medios).toEqual([
      [
        "Efectivo · $ 5.000,00",
        "Banco cooperativo de la provincia · Cuenta corriente en pesos · $ 2.000,00",
      ],
      ["Efectivo"],
    ]);
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it.each([360, 390])(
    "a %i px con letra 28 los renglones por medio no desbordan",
    async (ancho) => {
      await page.viewport(ancho, 700);
      document.documentElement.style.fontSize = "28px";
      try {
        await render(armar(CON_DEVOLUCIONES).elemento(FICHA));
        await expect.element(page.getByRole("heading", { name: "Devoluciones" })).toBeVisible();
        for (const renglon of document.querySelectorAll("[data-medio-de-la-devolucion]"))
          expect(renglon.getBoundingClientRect().right).toBeLessThanOrEqual(ancho);
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
      } finally {
        document.documentElement.style.fontSize = "";
      }
    },
  );

  it.each([
    [360, "28px"],
    [390, "28px"],
    [360, ""],
    [390, ""],
  ])("a %i px %s un nombre de cuenta largo y sin espacios no desborda", async (ancho, letra) => {
    await page.viewport(ancho, 700);
    document.documentElement.style.fontSize = letra;
    try {
      const largo = "hosteria.norte.mercadopago".repeat(3);
      await render(
        armar({
          ...CON_DEVOLUCIONES,
          devoluciones: CON_DEVOLUCIONES.devoluciones.map((d) => ({
            ...d,
            porMedio: d.porMedio.map((l) => ({ ...l, cuentaNombre: largo })),
          })),
        }).elemento(FICHA),
      );
      await expect.element(page.getByRole("heading", { name: "Devoluciones" })).toBeVisible();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
      for (const r of document.querySelectorAll("[data-medio-de-la-devolucion]"))
        expect(r.scrollWidth).toBeLessThanOrEqual(r.clientWidth + 1);
    } finally {
      document.documentElement.style.fontSize = "";
    }
  });

  it("sin devoluciones no se dibuja la sección", async () => {
    await render(armar(HOJA).elemento(FICHA));
    expect(page.getByRole("heading", { name: "Devoluciones" }).elements()).toHaveLength(0);
  });

  it("«Anular» pide el motivo; con motivo manda la devolución y, anulada, cierra la hoja y relee la ficha", async () => {
    const { anularDevolucion, elemento } = armar(CON_DEVOLUCIONES);
    await render(elemento(FICHA));
    await userEvent.click(
      document.querySelector("[data-devolucion] button") as unknown as HTMLElement,
    );
    const hoja = page.getByRole("dialog");
    await userEvent.click(hoja.getByRole("button", { name: "Anular", exact: true }));
    await expect.element(page.getByText("Escribí el motivo")).toBeVisible();
    expect(anularDevolucion).not.toHaveBeenCalled();
    await userEvent.fill(hoja.getByRole("textbox", { name: "Motivo" }), "Se cargó mal");
    const anular = hoja.getByRole("button", { name: "Anular", exact: true });
    await userEvent.click(anular);
    await userEvent.click(anular, { force: true }).catch(() => undefined);
    await vi.waitFor(() => {
      expect(router.refresh).toHaveBeenCalledTimes(1);
    });
    expect(anularDevolucion).toHaveBeenCalledTimes(1);
    expect(anularDevolucion).toHaveBeenCalledWith(
      expect.objectContaining({ devolucionId: DEVOLUCION, motivo: "Se cargó mal" }),
    );
    expect(page.getByRole("dialog").elements()).toHaveLength(0);
  });

  it("anular rechazado (otra persona ya la anuló) muestra el genérico adentro y relee la ficha", async () => {
    const { elemento } = armar(CON_DEVOLUCIONES, { anular: () => Promise.resolve(GENERICO) });
    await render(elemento(FICHA));
    await userEvent.click(
      document.querySelector("[data-devolucion] button") as unknown as HTMLElement,
    );
    const hoja = page.getByRole("dialog");
    await userEvent.fill(hoja.getByRole("textbox", { name: "Motivo" }), "Se cargó mal");
    await userEvent.click(hoja.getByRole("button", { name: "Anular", exact: true }));
    await expect.element(hoja.getByText("Esta acción no está permitida")).toBeVisible();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("«Anular» una devolución: usa su texto y repite la misma clave", async () => {
    let cortada = true;
    const { anularDevolucion, elemento } = armar(CON_DEVOLUCIONES, {
      anular: () => (cortada ? Promise.reject(new Error("red cortada")) : Promise.resolve(ANULADA)),
    });
    await render(elemento(FICHA));
    await userEvent.click(
      document.querySelector("[data-devolucion] button") as unknown as HTMLElement,
    );
    const hoja = page.getByRole("dialog");
    await userEvent.fill(hoja.getByRole("textbox", { name: "Motivo" }), "Se cargó mal");
    const anular = () => hoja.getByRole("button", { name: "Anular", exact: true });
    await userEvent.click(anular());
    await expect
      .element(
        page.getByText(
          "Todavía no figura la anulación de la devolución. Volvé a tocar “Anular”: si la anterior entró, no se anula dos veces.",
        ),
      )
      .toBeVisible();
    await expect.element(anular()).toBeEnabled();
    const antes = anularDevolucion.mock.calls.length;
    cortada = false;
    await userEvent.click(anular());
    await vi.waitFor(() => {
      expect(anularDevolucion.mock.calls.length).toBe(antes + 1);
    });
    // El nuevo toque lleva la MISMA clave y el mismo pedido: no entra dos veces.
    expect(new Set(anularDevolucion.mock.calls.map((c) => JSON.stringify(c[0]))).size).toBe(1);
  });
});

describe("sin permiso para devolver (DEC-PAN-138)", () => {
  const MOTIVO =
    "No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «Devolver dinero de un cobro».";

  it.each([390, 1280])(
    "a %i px: «Devolver» y «Anular» de un ticket cobrado salen apagados, con el permiso a pedir escrito una sola vez",
    async (ancho) => {
      await page.viewport(ancho, 844);
      const { elemento, devolver } = armar(HOJA);
      await render(
        <ProveedorDelPermisoDeDevolver permiso={{ permitida: false, motivo: MOTIVO }}>
          {elemento(FICHA)}
        </ProveedorDelPermisoDeDevolver>,
      );
      await expect
        .element(page.getByRole("button", { name: "Devolver", exact: true }))
        .toBeDisabled();
      await expect
        .element(page.getByRole("button", { name: "Anular", exact: true }))
        .toBeDisabled();
      await expect.element(page.getByText(MOTIVO)).toBeVisible();
      expect(page.getByText(MOTIVO).elements()).toHaveLength(1);
      for (const nombre of ["Devolver", "Anular"])
        await expect
          .element(page.getByRole("button", { name: nombre, exact: true }))
          .toHaveAccessibleDescription(MOTIVO);
      expect(devolver).not.toHaveBeenCalled();
    },
  );

  const DEVUELTA: HojaDeDevolver = {
    ...HOJA,
    devoluciones: [
      {
        devolucionId: "d1",
        importe: monto("7000.00"),
        motivo: "Cobro de más",
        registradaEn: "2026-11-18T01:00:00.000Z",
        registradaPor: null,
        anulada: false,
        porMedio: [
          {
            medioTipo: "EFECTIVO",
            medioNombre: null,
            cuentaNombre: null,
            importe: monto("7000.00"),
          },
        ],
      },
    ],
  };
  const CASOS = [360, 390].flatMap((ancho) =>
    ["", "24px"].flatMap((letra) =>
      (
        [
          ["con la hoja", HOJA],
          ["con una devolución", DEVUELTA],
          ["sin la hoja", null],
        ] as const
      ).map(([caso, hoja]) => ({ ancho, letra, caso, hoja })),
    ),
  );

  it.each(CASOS)(
    "a $ancho px $letra, $caso: al final de la ficha el pie no tapa el contenido",
    async ({ ancho, letra, hoja }) => {
      await page.viewport(ancho, 700);
      document.documentElement.style.fontSize = letra;
      try {
        const { elemento } = armar(hoja);
        await render(
          // El mismo margen que le da `PlantillaOperacion` a cada pantalla: el pie lo ocupa hasta los bordes.
          <main style={{ padding: "var(--espacio-4)" }}>
            <ProveedorDelPermisoDeDevolver permiso={{ permitida: false, motivo: MOTIVO }}>
              {elemento(FICHA, hoja)}
            </ProveedorDelPermisoDeDevolver>
          </main>,
        );
        await expect.element(page.getByText(MOTIVO)).toBeVisible();
        const pie = (boton("Imprimir ticket").element().closest("section") as HTMLElement)
          .lastElementChild as HTMLElement;
        const cuerpo = pie.previousElementSibling as HTMLElement;
        window.scrollTo(0, document.documentElement.scrollHeight);
        expect(
          (cuerpo.lastElementChild as HTMLElement).getBoundingClientRect().bottom,
        ).toBeLessThanOrEqual(pie.getBoundingClientRect().top);
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
      } finally {
        document.documentElement.style.fontSize = "";
      }
    },
  );

  it("con una devolución hecha, su «Anular» también sale apagado y el motivo sigue una sola vez", async () => {
    const { elemento } = armar({
      ...HOJA,
      devoluciones: [
        {
          devolucionId: "d1",
          importe: monto("7000.00"),
          motivo: "Cobro de más",
          registradaEn: "2026-11-18T01:00:00.000Z",
          registradaPor: null,
          anulada: false,
          porMedio: [
            {
              medioTipo: "EFECTIVO",
              medioNombre: null,
              cuentaNombre: null,
              importe: monto("7000.00"),
            },
          ],
        },
      ],
    });
    await render(
      <ProveedorDelPermisoDeDevolver permiso={{ permitida: false, motivo: MOTIVO }}>
        {elemento(FICHA)}
      </ProveedorDelPermisoDeDevolver>,
    );
    const deLaDevolucion = document.querySelector("[data-devolucion] button") as HTMLButtonElement;
    await expect.element(deLaDevolucion).toBeDisabled();
    await expect.element(deLaDevolucion).toHaveAccessibleDescription(MOTIVO);
    expect(page.getByText(MOTIVO).elements()).toHaveLength(1);
  });
});

describe("devolver y anular una devolución sin respuesta", () => {
  it("«Devolver»: avisa que quedó sin confirmar y deja volver a tocar, con la misma clave", async () => {
    let cortada = true;
    const { devolver, elemento } = armar(HOJA, {
      devolver: () => (cortada ? Promise.reject(new Error("red cortada")) : Promise.resolve(HECHA)),
    });
    await render(elemento(FICHA));
    await userEvent.click(boton("Devolver"));
    const hoja = page.getByRole("dialog");
    await userEvent.fill(hoja.getByRole("textbox", { name: "Efectivo" }), "1000");
    await userEvent.fill(hoja.getByRole("textbox", { name: "Motivo" }), "Cobro de más");
    const enviar = () => hoja.getByRole("button", { name: "Devolver", exact: true });
    await userEvent.click(enviar());
    await expect
      .element(
        page.getByText(
          "Todavía no figura la devolución. Volvé a tocar “Devolver”: si la anterior entró, no se devuelve dos veces. No entregues la plata hasta que figure.",
        ),
      )
      .toBeVisible();
    await expect.element(enviar()).toBeEnabled();
    const antes = devolver.mock.calls.length;
    cortada = false;
    await userEvent.click(enviar());
    await vi.waitFor(() => {
      expect(devolver.mock.calls.length).toBe(antes + 1);
    });
    // El nuevo toque lleva la MISMA clave y el mismo pedido: no entra dos veces.
    expect(new Set(devolver.mock.calls.map((c) => JSON.stringify(c[0]))).size).toBe(1);
  });
});

describe("«Devolver» sin respuesta en un teléfono", () => {
  it.each(["24px", "28px"])("a 360×640 con letra %s es accesible", async (letra) => {
    await page.viewport(360, 640);
    try {
      document.documentElement.style.fontSize = letra;
      const { elemento } = armar(HOJA, {
        devolver: () => Promise.reject(new Error("red cortada")),
      });
      await render(elemento(FICHA));
      await userEvent.click(boton("Devolver"));
      const hoja = page.getByRole("dialog");
      await userEvent.fill(hoja.getByRole("textbox", { name: "Efectivo" }), "1000");
      await userEvent.fill(hoja.getByRole("textbox", { name: "Motivo" }), "Cobro de más");
      await userEvent.click(hoja.getByRole("button", { name: "Devolver", exact: true }));
      await expect
        .element(page.getByText("Todavía no figura la devolución.", { exact: false }))
        .toBeVisible();
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    } finally {
      document.documentElement.style.fontSize = "";
      await page.viewport(1280, 720);
    }
  });
});

describe("«Devolver» en efectivo sin conexión", () => {
  afterEach(() => {
    restaurarConexion();
  });

  it.each(["", "24px", "28px"])(
    "con letra %s dice que no se entregue la plata y la hoja se puede deslizar con el teclado",
    async (letra) => {
      await page.viewport(360, 640);
      try {
        document.documentElement.style.fontSize = letra;
        const { elemento } = armar(HOJA, {
          devolver: () => Promise.reject(new Error("red cortada")),
        });
        await render(elemento(FICHA));
        await userEvent.click(boton("Devolver"));
        const hoja = page.getByRole("dialog");
        await userEvent.fill(hoja.getByRole("textbox", { name: "Efectivo" }), "1000");
        await userEvent.fill(hoja.getByRole("textbox", { name: "Motivo" }), "Cobro de más");
        await userEvent.click(hoja.getByRole("button", { name: "Devolver", exact: true }));
        simularConexion(false);
        await expect
          .element(page.getByText("No entregues la plata hasta que figure.", { exact: true }))
          .toBeVisible();
        expect(await violacionesDeAccesibilidad()).toEqual([]);
      } finally {
        document.documentElement.style.fontSize = "";
        await page.viewport(1280, 720);
      }
    },
  );
});
