import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  errorDeCodigo,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { restaurarConexion, tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { FormularioDeAnularCobranzaACuenta } from "./FormularioDeAnularCobranzaACuenta.cliente";
import { PantallaDeSaldoAFavor } from "./PantallaDeSaldoAFavor.cliente";
import type { HojaDeSaldoAFavor } from "./modelo-de-saldo-a-favor";
import { textosDeSaldoAFavor } from "./textos-de-saldo-a-favor";

/**
 * «Aplicar saldo a favor» y «Anular cobranza a cuenta» (T1b-2b) en Chromium: lo que se ve, qué pedido sale (con el saldo a favor elegido a mano y sin moneda al aplicar; sin importe al deshacer), el doble toque (un solo envío),
 * lo que apaga los botones y el genérico. Lo que valida de verdad (permiso, topes, cliente) lo decide el servidor.
 */
const refrescar = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: refrescar }) }));

type Hecho = Readonly<{ yaExistia: boolean }>;
type Accion = (pedido: unknown) => Promise<Respuesta<Hecho>>;
const HECHO: Respuesta<Hecho> = { ok: true, dato: { yaExistia: false } };
const CONEXION = { sinConexion: "Sin conexión", verificando: "Verificando", enviando: "Enviando" };

const HOJA: HojaDeSaldoAFavor = {
  cliente: { id: "cliente-1", nombre: "Hotel Patagonia S.A." },
  saldoAFavor: { moneda: "ARS", monto: "500.00" },
  creditos: [
    { creditoId: "credito-1", fecha: "2026-12-10", pendiente: { moneda: "ARS", monto: "300.00" } },
    { creditoId: "credito-2", fecha: "2026-12-11", pendiente: { moneda: "ARS", monto: "200.00" } },
  ],
  deudas: [
    {
      cargoId: "cargo-1",
      fecha: "2026-12-12",
      venceEl: "2027-01-11",
      vencida: false,
      pendiente: { moneda: "ARS", monto: "800.00" },
      ticket: { numero: 1102, canal: "SALON", sucursal: "Centro" },
    },
  ],
  aplicaciones: [
    {
      creditoId: "credito-1",
      cargoId: "cargo-9",
      importe: { moneda: "ARS", monto: "200.00" },
      deuda: { fecha: "2026-12-01", ticket: { numero: 1001, canal: "MOSTRADOR", sucursal: null } },
    },
  ],
};

async function saldo(o: Partial<{ puede: boolean; aplicar: Accion; deshacer: Accion }> = {}) {
  const aplicar = vi.fn<Accion>(o.aplicar ?? (() => Promise.resolve(HECHO)));
  const deshacer = vi.fn<Accion>(o.deshacer ?? (() => Promise.resolve(HECHO)));
  await render(
    <PantallaDeSaldoAFavor
      hoja={HOJA}
      textos={textosDeSaldoAFavor()}
      conexion={CONEXION}
      puedeAplicar={o.puede ?? true}
      puedeDeshacer={o.puede ?? true}
      aplicar={aplicar}
      deshacer={deshacer}
      hrefDeLaFicha="/caja/cuenta-corriente/cliente-1"
      esperaEntreVerificacionesMs={10}
    />,
  );
  return { aplicar, deshacer };
}

const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });

afterEach(() => {
  restaurarConexion();
  refrescar.mockClear();
});

describe("PantallaDeSaldoAFavor", () => {
  it("muestra el saldo a favor, la única deuda elegida y lo ya aplicado; sin violaciones de accesibilidad", async () => {
    await saldo();
    await expect.element(page.getByText("$ 500,00", { exact: true })).toBeVisible();
    await expect
      .element(page.getByRole("combobox", { name: "Deuda a la que se aplica" }))
      .toHaveValue("cargo-1");
    await expect
      .element(page.getByRole("option", { name: "1102 · Salón · 12/12/2026 · $ 800,00" }))
      .toBeInTheDocument();
    await expect.element(page.getByText("1001 · Mostrador · 01/12/2026")).toBeVisible();
    // El saldo a favor nunca se elige solo: ni con uno ni con varios.
    await expect.element(page.getByRole("combobox", { name: "Saldo a favor" })).toHaveValue("");
    await expect
      .element(page.getByRole("option", { name: "10/12/2026 · $ 300,00" }))
      .toBeInTheDocument();
    await expect.element(boton("Aplicar")).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("en el celular la tabla de lo aplicado se desliza sola, no la página, y la zona recibe el foco con su título como nombre", async () => {
    await page.viewport(390, 844);
    await saldo();
    const zona = page.getByRole("region", { name: textosDeSaldoAFavor().aplicado });
    await expect.element(zona).toHaveAttribute("tabindex", "0");
    expect(getComputedStyle(zona.element()).overflowX).toBe("auto");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin elegir el saldo a favor, «Aplicar» no sale", async () => {
    const { aplicar } = await saldo();
    await userEvent.fill(page.getByRole("textbox", { name: "Importe a aplicar" }), "100");
    await expect.element(boton("Aplicar")).toBeDisabled();
    expect(aplicar).not.toHaveBeenCalled();
  });

  it("aplicar manda el saldo a favor elegido, la deuda y el monto (sin moneda); un doble toque manda UN pedido y relee la página", async () => {
    const { aplicar } = await saldo();
    await userEvent.selectOptions(
      page.getByRole("combobox", { name: "Saldo a favor" }),
      "credito-2",
    );
    await userEvent.fill(page.getByRole("textbox", { name: "Importe a aplicar" }), "200");
    await userEvent.dblClick(boton("Aplicar"));
    await vi.waitFor(() => {
      expect(refrescar).toHaveBeenCalled();
    });
    expect(aplicar).toHaveBeenCalledTimes(1);
    const { claveIdempotencia, ...resto } = aplicar.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(typeof claveIdempotencia).toBe("string");
    expect(resto).toEqual({
      clienteId: "cliente-1",
      creditoId: "credito-2",
      cargoId: "cargo-1",
      monto: "200.00",
    });
  });

  it("un importe mayor que el saldo elegido o que la deuda se dice antes de mandar, y «Aplicar» queda apagado", async () => {
    const { aplicar } = await saldo();
    await userEvent.selectOptions(
      page.getByRole("combobox", { name: "Saldo a favor" }),
      "credito-2",
    );
    const importe = page.getByRole("textbox", { name: "Importe a aplicar" });
    await userEvent.fill(importe, "200,01");
    await expect
      .element(
        page.getByText("No podés aplicar más que el saldo a favor: $ 200,00.", { exact: true }),
      )
      .toBeVisible();
    await expect.element(boton("Aplicar")).toBeDisabled();
    await userEvent.fill(importe, "200");
    await expect.element(boton("Aplicar")).toBeEnabled();
    expect(aplicar).not.toHaveBeenCalled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("otra persona usó el saldo: la hoja se relee y el rechazo sigue a la vista con lo elegido; al mandar de nuevo se olvida", async () => {
    let rechaza = true;
    const aplicar = vi.fn<Accion>(() =>
      Promise.resolve(
        rechaza ? { ok: false, error: errorDeCodigo("CAJA_ACCION_NO_PERMITIDA") } : HECHO,
      ),
    );
    const pantalla = (hoja: HojaDeSaldoAFavor) => (
      <PantallaDeSaldoAFavor
        hoja={hoja}
        textos={textosDeSaldoAFavor()}
        conexion={CONEXION}
        puedeAplicar
        puedeDeshacer
        aplicar={aplicar}
        deshacer={() => Promise.resolve(HECHO)}
        hrefDeLaFicha={null}
      />
    );
    const vista = await render(pantalla(HOJA));
    const credito = page.getByRole("combobox", { name: "Saldo a favor" });
    const importe = page.getByRole("textbox", { name: "Importe a aplicar" });
    await userEvent.selectOptions(credito, "credito-1");
    await userEvent.fill(importe, "300");
    tocar(boton("Aplicar"));
    const rechazo = page.getByText("Esta acción no está permitida");
    await expect.element(rechazo).toBeVisible();
    await vi.waitFor(() => {
      expect(refrescar).toHaveBeenCalled();
    });
    await vista.rerender(pantalla({ ...HOJA, saldoAFavor: { moneda: "ARS", monto: "300.00" } }));
    await expect.element(page.getByText("$ 300,00", { exact: true })).toBeVisible();
    await expect.element(rechazo).toBeVisible();
    await expect.element(credito).toHaveValue("credito-1");
    await expect.element(importe).toHaveValue("300,00");
    rechaza = false;
    tocar(boton("Aplicar"));
    await expect.element(rechazo).not.toBeInTheDocument();
    expect(aplicar).toHaveBeenCalledTimes(2);
    const claves = aplicar.mock.calls.map(
      (c) => (c[0] as Record<string, unknown>)["claveIdempotencia"],
    );
    expect(claves[0]).not.toBe(claves[1]);
  });

  it("deshacer manda el par sin importe", async () => {
    const { deshacer } = await saldo();
    tocar(boton("Deshacer"));
    await vi.waitFor(() => {
      expect(deshacer).toHaveBeenCalledTimes(1);
    });
    const { claveIdempotencia, ...resto } = deshacer.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(typeof claveIdempotencia).toBe("string");
    expect(resto).toEqual({ clienteId: "cliente-1", creditoId: "credito-1", cargoId: "cargo-9" });
  });

  it("sin permiso, «Aplicar» y «Deshacer» salen apagados; un rechazo muestra el genérico", async () => {
    await saldo({ puede: false });
    await userEvent.fill(page.getByRole("textbox", { name: "Importe a aplicar" }), "300");
    await expect.element(boton("Aplicar")).toBeDisabled();
    await expect.element(boton("Deshacer")).toBeDisabled();
  });

  it("un rechazo del servidor muestra el genérico", async () => {
    await saldo({
      aplicar: () =>
        Promise.resolve({ ok: false, error: errorDeCodigo("CAJA_ACCION_NO_PERMITIDA") }),
    });
    await userEvent.selectOptions(
      page.getByRole("combobox", { name: "Saldo a favor" }),
      "credito-1",
    );
    await userEvent.fill(page.getByRole("textbox", { name: "Importe a aplicar" }), "300");
    tocar(boton("Aplicar"));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
  });
});

describe("FormularioDeAnularCobranzaACuenta", () => {
  async function anular(o: Partial<{ puede: boolean }> = {}) {
    const accion = vi.fn<Accion>(() => Promise.resolve(HECHO));
    await render(
      <FormularioDeAnularCobranzaACuenta
        ingresoId="ingreso-1"
        textos={textosDeSaldoAFavor()}
        conexion={CONEXION}
        puedeAnular={o.puede ?? true}
        anular={accion}
        hrefDeLaFicha="/caja/cuenta-corriente/cliente-1"
        esperaEntreVerificacionesMs={10}
      />,
    );
    return accion;
  }

  it("sin motivo o sin permiso, «Anular cobranza» sale apagado; sin violaciones de accesibilidad", async () => {
    await anular();
    await expect.element(boton("Anular cobranza")).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("con motivo, un doble toque anula UNA vez y muestra «Anulado»", async () => {
    const accion = await anular();
    await userEvent.fill(
      page.getByRole("textbox", { name: "Motivo de la anulación (obligatorio)" }),
      "  Se cargó por error ",
    );
    await userEvent.dblClick(boton("Anular cobranza"));
    await expect.element(page.getByText("Anulado", { exact: true })).toBeVisible();
    expect(accion).toHaveBeenCalledTimes(1);
    const { claveIdempotencia, ...resto } = accion.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(typeof claveIdempotencia).toBe("string");
    expect(resto).toEqual({ ingresoId: "ingreso-1", motivo: "Se cargó por error" });
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin permiso queda apagado aunque haya motivo", async () => {
    await anular({ puede: false });
    await userEvent.fill(
      page.getByRole("textbox", { name: "Motivo de la anulación (obligatorio)" }),
      "x",
    );
    await expect.element(boton("Anular cobranza")).toBeDisabled();
  });
});

const SENA = {
  senaId: "sena-1",
  cargoId: "cargo-7",
  importe: { moneda: "ARS", monto: "500.00" },
  fecha: "2026-12-31",
  factura: {
    tipo: "FACTURA_DE_VENTA" as const,
    comprobante: "FACTURA_B",
    puntoDeVenta: 1,
    numero: 2,
  },
  conNotaDeCredito: false,
};
const NOMBRE_DE_LA_SENA = "Seña · Factura B 0001-00000002 · 31/12/2026";

async function conSena(
  o: Partial<{ puede: boolean; conNota: boolean; deshacerSena: Accion }> = {},
) {
  const deshacerSena = vi.fn<Accion>(o.deshacerSena ?? (() => Promise.resolve(HECHO)));
  await render(
    <PantallaDeSaldoAFavor
      hoja={{
        ...HOJA,
        aplicaciones: [],
        senas: [{ ...SENA, conNotaDeCredito: o.conNota ?? false }],
      }}
      textos={textosDeSaldoAFavor()}
      conexion={CONEXION}
      puedeAplicar
      puedeDeshacer
      aplicar={() => Promise.resolve(HECHO)}
      deshacer={() => Promise.resolve(HECHO)}
      ofertaDeDeshacerSena={{ puede: o.puede ?? true, motivo: "Pedíselo al gerente" }}
      deshacerSena={deshacerSena}
      hrefDeLaFicha={null}
      esperaEntreVerificacionesMs={10}
    />,
  );
  return { deshacerSena };
}

describe("Deshacer una seña aplicada", () => {
  it("la ventana dice cuál y cuánto, avisa que no tiene vuelta y no confirma sin motivo", async () => {
    await conSena();
    await expect.element(page.getByText(NOMBRE_DE_LA_SENA)).toBeVisible();
    tocar(boton("Deshacer"));
    const ventana = page.getByRole("dialog");
    await expect.element(ventana.getByText(`${NOMBRE_DE_LA_SENA} · $ 500,00`)).toBeVisible();
    await expect
      .element(ventana.getByText("Después no vas a poder descontar esta seña de la misma factura."))
      .toBeVisible();
    await expect.element(ventana.getByRole("button", { name: "Deshacer" })).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("manda lo que se vio y el motivo; un rechazo queda en la ventana sin borrar lo escrito y el reintento repite la clave", async () => {
    const { deshacerSena } = await conSena({
      deshacerSena: () =>
        Promise.resolve({ ok: false, error: errorDeCodigo("RESERVAS_SENA_APLICADA_MOTIVO") }),
    });
    tocar(boton("Deshacer"));
    const ventana = page.getByRole("dialog");
    const motivo = ventana.getByRole("textbox");
    await userEvent.fill(motivo, "123");
    tocar(ventana.getByRole("button", { name: "Deshacer" }));
    await expect
      .element(ventana.getByText("El motivo tiene que decir por qué, con palabras."))
      .toBeVisible();
    await expect.element(motivo).toHaveValue("123");
    tocar(ventana.getByRole("button", { name: "Deshacer" }));
    await vi.waitFor(() => expect(deshacerSena).toHaveBeenCalledTimes(2));
    const [primero, segundo] = deshacerSena.mock.calls.map((c) => c[0]);
    expect(primero).toMatchObject({
      senaId: "sena-1",
      cargoId: "cargo-7",
      monto: "500.00",
      motivo: "123",
    });
    expect(segundo).toEqual(primero);
  });

  it("si se corta la red, la ventana queda con lo escrito y el reintento repite la clave", async () => {
    const { deshacerSena } = await conSena({
      deshacerSena: () => Promise.reject(new Error("sin red")),
    });
    tocar(boton("Deshacer"));
    const ventana = page.getByRole("dialog");
    const motivo = ventana.getByRole("textbox");
    await userEvent.fill(motivo, "Era de otra reserva");
    tocar(ventana.getByRole("button", { name: "Deshacer" }));
    await expect.element(ventana.getByRole("alert")).toBeVisible();
    await expect.element(motivo).toHaveValue("Era de otra reserva");
    tocar(ventana.getByRole("button", { name: "Deshacer" }));
    await vi.waitFor(() => expect(deshacerSena).toHaveBeenCalledTimes(2));
    expect(deshacerSena.mock.calls[1]?.[0]).toEqual(deshacerSena.mock.calls[0]?.[0]);
  });

  it("sin permiso o con nota de crédito el botón sale apagado diciendo por qué", async () => {
    await conSena({ puede: false });
    await expect.element(boton("Deshacer")).toBeDisabled();
    await expect.element(page.getByText("Pedíselo al gerente")).toBeInTheDocument();
  });

  it("con nota de crédito en la factura", async () => {
    await conSena({ conNota: true });
    await expect.element(boton("Deshacer")).toBeDisabled();
    await expect
      .element(
        page.getByText("Esta acción no está permitida: la factura tiene una nota de crédito."),
      )
      .toBeInTheDocument();
  });
});
