import { accesoALaNotaDeCredito, type AccesoALaNota } from "../cobrar/acceso-a-la-nota";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  errorDeCodigo,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { resolverPendiente } from "../../patrones/pendientes-de-confirmar";
import { restaurarConexion, tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { TicketAnulado } from "../cobrar/modelo-de-cobro";
import { textosDeCobrar } from "../cobrar/textos-de-cobrar";
import { FichaDelTicket } from "./FichaDelTicket.cliente";
import type { HojaDeDevolver } from "./modelo-de-devolver";
import type { FichaDelTicketParaLaPantalla } from "./modelo-de-tickets-del-dia";
import { textosDeTicketsDelDia } from "./textos-de-tickets-del-dia";

/**
 * VFCP-9: la hoja de «Anular» de la ficha de un ticket COBRADO (maqueta `anular-ticket-cobrado.html`, aprobada por el dueño el 05/12/2026). Anular devuelve el dinero en la misma operación: la hoja
 * muestra lo que devolvería el servidor por medio (no lo calcula ni lo manda), la caja de donde sale y el motivo; del pedido solo viaja la caja. Sin una caja abierta no se ofrece anular; sin nada por
 * devolver o sin cobrar, la hoja es la de siempre.
 */

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => {
  router.push.mockReset();
  router.refresh.mockReset();
  // Lo «sin confirmar» vive en la memoria de la página (DEC-VEN-171): un envío que un test deja en vuelo no pasa al siguiente.
  resolverPendiente(`anulacion:${UUID}`, "HECHO");
});
afterEach(() => {
  restaurarConexion();
  vi.restoreAllMocks();
});

const monto = (m: string) => ({ moneda: "ARS", monto: m });
const UUID = "0b0b0b0b-1111-4222-8333-444444444444";
const COBRANZA = "0b0b0b0b-1111-4222-8333-4444444444b1";
const MEDIO_EFECTIVO = "0b0b0b0b-1111-4222-8333-4444444444e1";
const MEDIO_TARJETA = "0b0b0b0b-1111-4222-8333-4444444444e2";
const CAJA = "0b0b0b0b-1111-4222-8333-4444444444c1";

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
  caja: { id: CAJA, nombre: "Caja principal" },
  cobranzaId: COBRANZA,
  cobros: [],
  anulacion: null,
  imprimible: true,
  deLaMesa: null,
};

const HOJA: HojaDeDevolver = {
  cobranzaId: COBRANZA,
  medios: [],
  caja: { cajaId: CAJA, nombre: "Caja principal" },
  resto: [
    {
      medioDePagoId: MEDIO_EFECTIVO,
      cuentaDeCobroId: null,
      medioTipo: "EFECTIVO",
      medioNombre: null,
      cuentaNombre: null,
      importe: monto("6000.00"),
    },
    {
      medioDePagoId: MEDIO_TARJETA,
      cuentaDeCobroId: null,
      medioTipo: "TARJETA_DEBITO",
      medioNombre: null,
      cuentaNombre: null,
      importe: monto("4000.00"),
    },
  ],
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
      medioDePagoId: MEDIO_TARJETA,
      cuentaDeCobroId: null,
      medioTipo: "TARJETA_DEBITO",
      medioNombre: null,
      cuentaNombre: null,
      cobrado: monto("4000.00"),
    },
  ],
  yaDevuelto: monto("0.00"),
  quedaPorDevolver: monto("10000.00"),
  devoluciones: [],
};

const ANULADO: Respuesta<TicketAnulado> = {
  ok: true,
  dato: { ticketId: UUID, numero: 14, estado: "ANULADO" },
};
type Anular = (pedido: unknown) => Promise<Respuesta<TicketAnulado>>;

function armar(
  hoja: HojaDeDevolver | null,
  ficha: FichaDelTicketParaLaPantalla = FICHA,
  accesoACompensar?: Readonly<{ href: string; texto: string }>,
  accesoALaNota?: AccesoALaNota,
  respuesta: Respuesta<TicketAnulado> = ANULADO,
) {
  const anular = vi.fn<Anular>(() => Promise.resolve(respuesta));
  const elemento = (
    <FichaDelTicket
      ficha={ficha}
      textos={textosDeTicketsDelDia()}
      textosDeCobrar={textosDeCobrar()}
      anular={anular}
      accesoACompensar={accesoACompensar}
      accesoALaNota={accesoALaNota}
      imprimir={() => Promise.resolve({ ok: false, error: { codigo: "x" } as never })}
      hojaDeDevolver={hoja}
      devolver={() => Promise.resolve({ ok: false, error: { codigo: "x" } as never })}
      anularDevolucion={() => Promise.resolve({ ok: false, error: { codigo: "x" } as never })}
      esperaEntreVerificacionesMs={10}
    />
  );
  return { anular, elemento };
}

const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });
const hoja = () => page.getByRole("dialog");
const delCuadro = (nombre: string) => hoja().getByRole("button", { name: nombre, exact: true });

describe("anular un ticket cobrado: la hoja de la ficha", () => {
  it("muestra lo que se devuelve por medio con el total y la caja; es accesible; «Cancelar» va antes que el botón", async () => {
    await render(armar(HOJA).elemento);
    await userEvent.click(boton("Anular"));
    await expect
      .element(hoja().getByRole("heading", { name: "Anular y devolver el dinero" }))
      .toBeVisible();
    await expect.element(hoja().getByText("Se devuelve en caja:")).toBeVisible();
    await expect.element(hoja().getByText("Caja principal")).toBeVisible();
    await expect.element(hoja().getByText("Efectivo").first()).toBeVisible();
    await expect.element(hoja().getByText("$ 6.000,00")).toBeVisible();
    await expect.element(hoja().getByText("Tarjeta de débito").first()).toBeVisible();
    await expect.element(hoja().getByText("$ 4.000,00")).toBeVisible();
    await expect.element(hoja().getByText("$ 10.000,00")).toBeVisible();
    expect(hoja().getByText("Devuelto en parte antes").elements()).toHaveLength(0);
    const nombres = hoja()
      .getByRole("button")
      .elements()
      .map((b) => b.textContent);
    expect(nombres.indexOf("Cancelar")).toBeLessThan(
      nombres.indexOf("Anular y devolver el dinero"),
    );
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  const PARTE =
    "Es una parte de una mesa dividida. Si la anulás, no vas a poder volver a cobrarla desde la mesa.";
  const ENTERA = "Si anulás este cobro, la mesa no se vuelve a abrir.";
  const RECOBRAR = "Para volver a cobrarla, hacé una venta nueva en Venta rápida.";

  const COMPARTIDO =
    "Es parte de un plato compartido. Si lo volvés a vender, avisale a quien controla el stock: puede descontarse dos veces.";

  it.each([
    ["PARTE", false, `${PARTE} ${RECOBRAR}`],
    ["ENTERA", false, `${ENTERA} ${RECOBRAR}`],
    ["PARTE", true, `${PARTE} ${COMPARTIDO}`],
  ] as const)(
    "el ticket de una mesa (%s, plato compartido: %s) avisa ANTES de confirmar; con plato compartido no manda a venderlo de nuevo",
    async (forma, conPlatoCompartido, aviso) => {
      const { anular, elemento } = armar(HOJA, {
        ...FICHA,
        deLaMesa: { forma, conPlatoCompartido },
      });
      await render(elemento);
      await userEvent.click(boton("Anular"));
      await expect.element(hoja().getByText(aviso, { exact: true })).toBeVisible();
      expect(hoja().getByText(RECOBRAR, { exact: false }).elements()).toHaveLength(
        conPlatoCompartido ? 0 : 1,
      );
      expect(anular).not.toHaveBeenCalled();
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    },
  );

  it("si el stock volvió a un producto oculto, anulado el ticket lo avisa en la ficha (DEC-STK-041)", async () => {
    const { anular, elemento } = armar(HOJA);
    anular.mockResolvedValueOnce({
      ok: true,
      dato: {
        ticketId: UUID,
        numero: 14,
        estado: "ANULADO",
        productosOcultos: ["Uno", "Dos", "Tres", "Cuatro", "Cinco", "Seis", "Siete"],
      },
    });
    await render(elemento);
    await userEvent.click(boton("Anular"));
    await userEvent.fill(hoja().getByRole("textbox", { name: "Motivo" }), "Se cobró mal");
    await userEvent.click(delCuadro("Anular y devolver el dinero"));
    await expect
      .element(
        page.getByText(
          "El stock volvió a productos ocultos: Uno, Dos, Tres, Cuatro, Cinco y 2 más.",
          {
            exact: false,
          },
        ),
      )
      .toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("un ticket que no es de una mesa no avisa nada de mesas", async () => {
    await render(armar(HOJA).elemento);
    await userEvent.click(boton("Anular"));
    expect(hoja().getByText("Venta rápida", { exact: false }).elements()).toHaveLength(0);
  });

  it("sin motivo no manda nada; con motivo manda SOLO la caja (nunca importes, medios ni líneas) y, anulado, cierra y vuelve a leer la ficha", async () => {
    const { anular, elemento } = armar(HOJA);
    await render(elemento);
    await userEvent.click(boton("Anular"));
    await userEvent.click(delCuadro("Anular y devolver el dinero"));
    await expect.element(page.getByText("Escribí el motivo")).toBeVisible();
    expect(anular).not.toHaveBeenCalled();
    await userEvent.fill(hoja().getByRole("textbox", { name: "Motivo" }), "Se cobró de más");
    await userEvent.click(delCuadro("Anular y devolver el dinero"));
    await vi.waitFor(() => {
      expect(router.refresh).toHaveBeenCalledTimes(1);
    });
    expect(anular).toHaveBeenCalledTimes(1);
    const pedido = anular.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(pedido).toMatchObject({
      ticketId: UUID,
      ejemplarBaseId: "ejemplar-1",
      motivo: "Se cobró de más",
      cajaId: CAJA,
    });
    expect(Object.keys(pedido).sort()).toEqual(
      [
        "cajaId",
        "claveIdempotencia",
        "ejemplarBaseId",
        "ejemplarNuevoId",
        "motivo",
        "ticketId",
      ].sort(),
    );
    expect(page.getByRole("dialog").elements()).toHaveLength(0);
  });

  it("DOBLE TOQUE en el botón: una sola anulación", async () => {
    const { anular, elemento } = armar(HOJA);
    await render(elemento);
    await userEvent.click(boton("Anular"));
    await userEvent.fill(hoja().getByRole("textbox", { name: "Motivo" }), "Se cobró de más");
    const confirmar = delCuadro("Anular y devolver el dinero");
    tocar(confirmar);
    tocar(confirmar);
    await vi.waitFor(() => {
      expect(router.refresh).toHaveBeenCalled();
    });
    expect(anular).toHaveBeenCalledTimes(1);
  });

  it("devuelto en parte antes: dice cuánto se devolvió y muestra solo el resto por medio", async () => {
    const parcial: HojaDeDevolver = {
      ...HOJA,
      yaDevuelto: monto("2500.00"),
      quedaPorDevolver: monto("7500.00"),
      resto: [
        {
          ...(HOJA.resto?.[0] as NonNullable<HojaDeDevolver["resto"]>[number]),
          importe: monto("3500.00"),
        },
        HOJA.resto?.[1] as NonNullable<HojaDeDevolver["resto"]>[number],
      ],
    };
    await render(armar(parcial).elemento);
    await userEvent.click(boton("Anular"));
    await expect.element(hoja().getByText("Devuelto en parte antes")).toBeVisible();
    await expect.element(hoja().getByText("$ 2.500,00")).toBeVisible();
    await expect.element(hoja().getByText("$ 3.500,00")).toBeVisible();
    await expect.element(hoja().getByText("$ 4.000,00")).toBeVisible();
    await expect.element(hoja().getByText("$ 7.500,00")).toBeVisible();
    expect(hoja().getByText("$ 6.000,00").elements()).toHaveLength(0);
  });

  it("sin una caja abierta: avisa que hay que abrirla, no ofrece anular y «Cancelar» cierra sin mandar nada", async () => {
    const { anular, elemento } = armar({ ...HOJA, caja: null });
    await render(elemento);
    await userEvent.click(boton("Anular"));
    await expect
      .element(hoja().getByText("Hay que abrir la caja para devolver el dinero."))
      .toBeVisible();
    expect(
      hoja()
        .getByRole("button", { name: /Anular/ })
        .elements(),
    ).toHaveLength(0);
    expect(hoja().getByText("Se devuelve en caja:").elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.click(delCuadro("Cancelar"));
    expect(page.getByRole("dialog").elements()).toHaveLength(0);
    expect(anular).not.toHaveBeenCalled();
  });

  it("si el servidor no pudo calcular el resto sin ambigüedad, no muestra la lista ni el total (el servidor rechaza al intentar)", async () => {
    await render(armar({ ...HOJA, resto: null }).elemento);
    await userEvent.click(boton("Anular"));
    await expect.element(hoja().getByText("Se devuelve en caja:")).toBeVisible();
    expect(hoja().getByText("$ 6.000,00").elements()).toHaveLength(0);
    expect(hoja().getByText("$ 10.000,00").elements()).toHaveLength(0);
  });

  it("ya devuelto todo por «Devolver»: la hoja de siempre, sin caja ni lista", async () => {
    const { anular, elemento } = armar({
      ...HOJA,
      yaDevuelto: monto("10000.00"),
      quedaPorDevolver: monto("0.00"),
      resto: [],
    });
    await render(elemento);
    await userEvent.click(boton("Anular"));
    await expect.element(hoja().getByRole("heading", { name: "Anular" })).toBeVisible();
    expect(hoja().getByText("Se devuelve en caja:").elements()).toHaveLength(0);
    await userEvent.fill(hoja().getByRole("textbox", { name: "Motivo" }), "Se cobró de más");
    await userEvent.click(delCuadro("Anular"));
    await vi.waitFor(() => {
      expect(anular).toHaveBeenCalledTimes(1);
    });
    expect(Object.keys(anular.mock.calls[0]?.[0] as object)).not.toContain("cajaId");
  });

  it("saldo a favor usado en parte: dice lo pagado y lo que queda, y anular no se traba", async () => {
    const { anular, elemento } = armar(HOJA, {
      ...FICHA,
      estado: "EMITIDO",
      quedaAFavorAlAnular: { moneda: "ARS", monto: "400.00" },
      yaPagadoAlAnular: { moneda: "ARS", monto: "1000.00" },
    });
    // Sin respuesta todavía: el segundo toque cae con el envío en vuelo.
    anular.mockImplementation(() => new Promise(() => {}));
    await render(elemento);
    await userEvent.click(boton("Anular"));
    await expect
      .element(
        hoja().getByText(
          /El cliente ya pagó \$\s1\.000,00 de esta venta\. Al anularla, le quedan \$\s400,00 a favor: el resto ya lo usó en otra venta\./,
        ),
      )
      .toBeVisible();
    expect(
      hoja()
        .getByText(/ese importe queda a su favor/)
        .elements(),
    ).toHaveLength(0);
    await userEvent.fill(hoja().getByRole("textbox"), "Se cargó mal");
    await userEvent.dblClick(delCuadro("Anular"));
    await vi.waitFor(() => {
      expect(anular).toHaveBeenCalledTimes(1);
    });
  });

  it.each([16, 24, 28])(
    "el aviso del saldo usado en parte entra a 360 px con DejaVu y letra de %i px, sin desborde",
    async (letra) => {
      document.documentElement.style.setProperty("--tipo-familia-cuerpo", '"DejaVu Sans"');
      await page.viewport(360, 2400);
      document.documentElement.style.fontSize = `${String(letra)}px`;
      try {
        const { elemento } = armar(HOJA, {
          ...FICHA,
          estado: "EMITIDO",
          quedaAFavorAlAnular: { moneda: "ARS", monto: "999999999.99" },
          yaPagadoAlAnular: { moneda: "ARS", monto: "999999999.99" },
        });
        await render(elemento);
        await userEvent.click(boton("Anular"));
        await expect.element(hoja().getByText(/a favor: el resto ya lo usó/)).toBeVisible();
        const cuadro = hoja().element();
        expect(cuadro.scrollWidth).toBeLessThanOrEqual(cuadro.clientWidth);
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
      } finally {
        document.documentElement.style.removeProperty("--tipo-familia-cuerpo");
        document.documentElement.style.fontSize = "";
        await page.viewport(414, 896);
      }
    },
  );

  it("venta a cuenta con pagos: avisa cuánto queda a favor antes de anular y no ofrece devolver plata por la caja", async () => {
    for (const estado of ["EMITIDO", "COBRADO"]) {
      const { anular, elemento } = armar(HOJA, {
        ...FICHA,
        estado,
        quedaAFavorAlAnular: { moneda: "ARS", monto: "1234.50" },
        ...(estado === "COBRADO" ? { sinDevolucionAlAnular: true as const } : {}),
      });
      const { unmount } = await render(elemento);
      await userEvent.click(boton("Anular"));
      await expect
        .element(
          hoja().getByText(
            /El cliente ya pagó \$\s1\.234,50 de esta venta\. Al anularla, ese importe queda a su favor en la cuenta\./,
          ),
        )
        .toBeVisible();
      await expect.element(hoja().getByRole("heading", { name: "Anular" })).toBeVisible();
      await userEvent.fill(hoja().getByRole("textbox"), "Se cargó mal");
      await userEvent.click(delCuadro("Anular"));
      await vi.waitFor(() => {
        expect(anular).toHaveBeenCalledTimes(1);
      });
      expect(Object.keys(anular.mock.calls[0]?.[0] as object)).not.toContain("cajaId");
      await unmount();
    }
  });

  it("con notas en la cuenta y sin aviso, anular una cobrada no promete devolver en la caja", async () => {
    const { anular, elemento } = armar(HOJA, {
      ...FICHA,
      estado: "COBRADO",
      sinDevolucionAlAnular: true,
    });
    await render(elemento);
    await userEvent.click(boton("Anular"));
    await userEvent.fill(hoja().getByRole("textbox"), "Se cargó mal");
    expect(hoja().element().textContent).not.toContain("Se devuelve en caja");
    await userEvent.click(delCuadro("Anular"));
    await vi.waitFor(() => {
      expect(anular).toHaveBeenCalledTimes(1);
    });
    expect(Object.keys(anular.mock.calls[0]?.[0] as object)).not.toContain("cajaId");
  });

  it("venta compensada: sin permiso dice a quién pedírselo; con permiso muestra el acceso a compensar", async () => {
    const rechazo = {
      ok: false,
      error: errorDeCodigo("VENTAS_VENTA_COMPENSADA"),
    } as Respuesta<TicketAnulado>;
    const sinPermiso = armar(HOJA, { ...FICHA, estado: "EMITIDO", cobranzaId: null });
    sinPermiso.anular.mockResolvedValue(rechazo);
    const primera = await render(sinPermiso.elemento);
    await userEvent.click(boton("Anular"));
    await userEvent.fill(hoja().getByRole("textbox"), "Se cargó mal");
    await userEvent.click(delCuadro("Anular"));
    await expect
      .element(
        hoja().getByText(
          /o pedile a alguien con el permiso «Compensar las cuentas de una parte» que la anule\./,
        ),
      )
      .toBeVisible();
    await primera.unmount();

    const conPermiso = armar(
      HOJA,
      { ...FICHA, estado: "EMITIDO", cobranzaId: null },
      {
        href: "/caja/cuenta-corriente/abc/compensar",
        texto: "Compensar cuentas",
      },
    );
    conPermiso.anular.mockResolvedValue(rechazo);
    await render(conPermiso.elemento);
    await userEvent.click(boton("Anular"));
    await userEvent.fill(hoja().getByRole("textbox"), "Se cargó mal");
    await userEvent.click(delCuadro("Anular"));
    await expect
      .element(hoja().getByRole("link", { name: "Compensar cuentas" }))
      .toHaveAttribute("href", "/caja/cuenta-corriente/abc/compensar");
    await expect
      .element(hoja().getByText(/Anulá primero la compensación en la cuenta del cliente\./))
      .toBeVisible();
    expect(document.body.textContent).not.toContain("pedile a alguien");
  });

  it("un ticket sin cobrar, o con la hoja sin poder leerse, se anula con la hoja de siempre", async () => {
    const sinCobrar = armar(HOJA, { ...FICHA, estado: "EMITIDO", cobranzaId: null });
    const { unmount } = await render(sinCobrar.elemento);
    await userEvent.click(boton("Anular"));
    await expect.element(hoja().getByRole("heading", { name: "Anular" })).toBeVisible();
    expect(hoja().getByText("Se devuelve en caja:").elements()).toHaveLength(0);
    await unmount();
    await render(armar(null).elemento);
    await userEvent.click(boton("Anular"));
    await expect.element(hoja().getByRole("heading", { name: "Anular" })).toBeVisible();
    expect(hoja().getByText("Se devuelve en caja:").elements()).toHaveLength(0);
  });

  it("eligiendo el medio (DEC-VEN-120): propone el del cobro, avisa lo del posnet mientras haya tarjeta y manda solo de qué par a cuál", async () => {
    const MEDIO_TRANSFERENCIA = "0b0b0b0b-1111-4222-8333-4444444444e3";
    const { anular, elemento } = armar({
      ...HOJA,
      medios: (
        [
          [MEDIO_EFECTIVO, "EFECTIVO"],
          [MEDIO_TARJETA, "TARJETA_DEBITO"],
          [MEDIO_TRANSFERENCIA, "TRANSFERENCIA"],
        ] as const
      ).map(([medioDePagoId, medioTipo]) => ({
        medioDePagoId,
        medioTipo,
        medioNombre: null,
        cuentas: [],
      })),
    });
    await render(elemento);
    await userEvent.click(boton("Anular"));
    const aviso = () =>
      hoja().getByText("Solo lo registra: el reverso se hace en el posnet").elements();
    const medios = () => hoja().getByRole("combobox", { name: "Medio" });
    await expect.element(medios().nth(1)).toHaveValue(MEDIO_TARJETA);
    expect(aviso()).toHaveLength(1);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.selectOptions(medios().nth(1), MEDIO_TRANSFERENCIA);
    await vi.waitFor(() => {
      expect(aviso()).toHaveLength(0);
    });
    await userEvent.fill(hoja().getByRole("textbox", { name: "Motivo" }), "Se cobró de más");
    await userEvent.click(delCuadro("Anular y devolver el dinero"));
    await vi.waitFor(() => {
      expect(anular).toHaveBeenCalledTimes(1);
    });
    expect(anular.mock.calls[0]?.[0]).toMatchObject({
      cajaId: CAJA,
      cambiosDeMedio: [
        {
          de: { medioDePagoId: MEDIO_TARJETA, cuentaDeCobroId: null },
          a: { medioDePagoId: MEDIO_TRANSFERENCIA, cuentaDeCobroId: null },
        },
      ],
    });
  });
});

describe("anular una venta con la factura acreditada en parte", () => {
  const rechazo = (codigo: string, clave: string, parametros?: Record<string, string>) =>
    ({
      ok: false,
      error: { codigo, clave, presentacion: "AVISO", ...(parametros ? { parametros } : {}) },
    }) as Respuesta<TicketAnulado>;
  const PARCIAL = rechazo("VENTAS_TICKET_CON_NOTA_PARCIAL", "ventas.error.ticket_con_nota_parcial");
  const TEXTO =
    "Esta venta tiene una nota de crédito por una parte. Para anularla, hacé antes la nota de crédito por el resto.";
  const intentar = async (elemento: React.ReactElement) => {
    await render(elemento);
    await userEvent.click(boton("Anular"));
    await userEvent.fill(hoja().getByRole("textbox", { name: "Motivo" }), "Se cobró de más");
    await userEvent.click(delCuadro("Anular y devolver el dinero"));
  };

  it("dice el motivo con el acceso directo a hacer la nota", async () => {
    const acceso = accesoALaNotaDeCredito({ permitida: true, motivo: null }, UUID);
    await intentar(armar(HOJA, FICHA, undefined, acceso, PARCIAL).elemento);
    await expect.element(hoja().getByText(TEXTO)).toBeVisible();
    await expect
      .element(hoja().getByRole("link", { name: "Anular con nota de crédito" }))
      .toHaveAttribute("href", `/facturacion/comprobantes/${UUID}/anular`);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin permiso no hay acceso y dice a quién pedírselo", async () => {
    const motivo = "No tenés permiso para hacer esto. Pedíselo a alguien con el permiso (X).";
    const acceso = accesoALaNotaDeCredito({ permitida: false, motivo }, UUID);
    await intentar(armar(HOJA, FICHA, undefined, acceso, PARCIAL).elemento);
    await expect.element(hoja().getByText(TEXTO)).toBeVisible();
    await expect.element(hoja().getByText(motivo)).toBeVisible();
    expect(hoja().getByRole("link").elements()).toHaveLength(0);
  });

  it("con el resto en trámite dice cuánto, sin acceso, y entra a 360 px con la letra más grande", async () => {
    const enTramite = rechazo("FISCAL_NOTA_EN_TRAMITE", "error.fiscal_nota_en_tramite", {
      importe: "1234567.89",
    });
    const acceso = accesoALaNotaDeCredito({ permitida: true, motivo: null }, UUID);
    await page.viewport(360, 780);
    document.documentElement.style.setProperty("--tipo-familia-cuerpo", "DejaVu Sans");
    document.documentElement.style.fontSize = "28px";
    try {
      await intentar(armar(HOJA, FICHA, undefined, acceso, enTramite).elemento);
      const aviso = hoja().getByText(
        /Hay una nota de crédito de \$\s1\.234\.567,89 en trámite en ARCA\./,
      );
      await expect.element(aviso).toBeVisible();
      expect(aviso.element().closest("[data-tono]")?.getAttribute("data-tono")).toBe("aviso");
      expect(aviso.element().scrollWidth).toBeLessThanOrEqual(aviso.element().clientWidth);
      expect(hoja().getByRole("link").elements()).toHaveLength(0);
    } finally {
      document.documentElement.style.fontSize = "";
      document.documentElement.style.removeProperty("--tipo-familia-cuerpo");
      await page.viewport(390, 844);
    }
  });
});

describe("anular con parte devuelta por otro medio", () => {
  const RECHAZO = {
    ok: false,
    error: errorDeCodigo("VENTAS_DEVOLUCION_PREVIA_POR_OTRO_MEDIO"),
  } as Respuesta<TicketAnulado>;

  it.each([
    [390, ""],
    [360, "28px"],
  ])(
    "a %i px %s dice qué pasó y cómo seguir, sin el genérico ni desbordar",
    async (ancho, letra) => {
      await page.viewport(ancho, 780);
      document.documentElement.style.fontSize = letra;
      try {
        await render(
          armar({ ...HOJA, resto: null }, FICHA, undefined, undefined, RECHAZO).elemento,
        );
        await userEvent.click(boton("Anular"));
        await userEvent.fill(hoja().getByRole("textbox", { name: "Motivo" }), "Se cobró de más");
        await userEvent.click(delCuadro("Anular y devolver el dinero"));
        await expect
          .element(
            hoja().getByText(
              "Ya se devolvió una parte por otro medio. Devolvé el resto con «Devolver», en la ficha del ticket, y después anulalo.",
            ),
          )
          .toBeVisible();
        expect(document.body.textContent).not.toContain("Esta acción no está permitida");
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
        expect(await violacionesDeAccesibilidad()).toEqual([]);
      } finally {
        document.documentElement.style.fontSize = "";
        await page.viewport(390, 844);
      }
    },
  );
});
