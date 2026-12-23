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
import { PantallaDeCobranzaACuenta } from "./PantallaDeCobranzaACuenta.cliente";
import {
  pedidoDeCobranzaACuenta,
  totalDeLosPagos,
  type CobranzaRegistrada,
  type HojaDeCobranzaACuenta,
  type VistaPreviaDelReparto,
} from "./modelo-de-cobranza-a-cuenta";
import { textosDeCobranzaACuenta } from "./textos-de-cobranza-a-cuenta";

/**
 * «Cobrar a cuenta» (T1b-2a) en Chromium: lo que se ve, que el reparto lo trae el SERVIDOR (la pantalla no reparte), el pedido con varios medios (solo el monto; la moneda la pone el servidor), el
 * doble toque (un solo pedido, misma clave), lo que apaga «Cobrar» y el recibo. Lo que valida de verdad (permiso, caja, jornada, reparto) lo decide el servidor.
 */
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
    cuentas: [{ id: "c-banco", tipo: "BANCO", nombre: "Banco 1" }],
    datosQuePide: nada,
    datosQueSePiden: nada,
  },
];
const CAJA = {
  cajaId: "caja-1",
  nombre: "Caja 1",
  estado: "ABIERTA" as const,
  sesionId: "sesion-1",
  fechaDeNegocio: "2026-12-14",
  jornadaVencida: false,
};
const HOJA: HojaDeCobranzaACuenta = {
  cliente: { id: "cliente-1", nombre: "Hotel Patagonia S.A." },
  saldo: { moneda: "ARS", monto: "2000.00" },
  saldoAFavor: { moneda: "ARS", monto: "0.00" },
  disponible: { moneda: "ARS", monto: "98000.00" },
  deudas: [
    {
      cargoId: "cargo-1",
      fecha: "2026-12-02",
      venceEl: "2027-01-01",
      vencida: false,
      pendiente: { moneda: "ARS", monto: "1000.00" },
      ticket: { numero: 1041, canal: "SALON", sucursal: "Centro" },
    },
    {
      cargoId: "cargo-2",
      fecha: "2026-12-09",
      venceEl: "2027-01-08",
      vencida: false,
      pendiente: { moneda: "ARS", monto: "1000.00" },
      ticket: { numero: 1057, canal: "SALON", sucursal: "Centro" },
    },
  ],
  sucursal: "Centro",
  cajas: [CAJA],
  jornadaActual: { fechaDeNegocio: "2026-12-14", estado: "ABIERTA" },
  opciones: { medios: MEDIOS, marcasDeTarjeta: [] },
};
const VISTA: VistaPreviaDelReparto = {
  imputaciones: [
    {
      cargoId: "cargo-1",
      pendiente: { moneda: "ARS", monto: "1000.00" },
      seImputa: { moneda: "ARS", monto: "1000.00" },
    },
    {
      cargoId: "cargo-2",
      pendiente: { moneda: "ARS", monto: "1000.00" },
      seImputa: { moneda: "ARS", monto: "1000.00" },
    },
  ],
  imputado: { moneda: "ARS", monto: "2000.00" },
  aFavor: { moneda: "ARS", monto: "500.00" },
};
const REGISTRADA: CobranzaRegistrada = {
  ingresoId: "ingreso-1",
  total: { moneda: "ARS", monto: "2500.00" },
  imputado: { moneda: "ARS", monto: "2000.00" },
  deudasImputadas: 2,
  aFavor: { moneda: "ARS", monto: "500.00" },
  saldoDelCliente: { moneda: "ARS", monto: "-500.00" },
  yaExistia: false,
};

let contador = 0;
const nuevoId = () => `id-${String(++contador)}`;
type Cobrar = (pedido: unknown) => Promise<Respuesta<CobranzaRegistrada>>;
type Previsualizar = (pedido: unknown) => Promise<Respuesta<VistaPreviaDelReparto>>;

async function pantalla(
  o: Partial<{
    hoja: HojaDeCobranzaACuenta;
    puedeCobrar: boolean;
    cobrar: Cobrar;
    previsualizar: Previsualizar;
  }> = {},
) {
  const cobrar = vi.fn<Cobrar>(o.cobrar ?? (() => Promise.resolve({ ok: true, dato: REGISTRADA })));
  const previsualizar = vi.fn<Previsualizar>(
    o.previsualizar ?? (() => Promise.resolve({ ok: true, dato: VISTA })),
  );
  await render(
    <PantallaDeCobranzaACuenta
      hoja={o.hoja ?? HOJA}
      textos={textosDeCobranzaACuenta()}
      textosDeCobrar={textosDeCobrar()}
      puedeCobrar={o.puedeCobrar ?? true}
      previsualizar={previsualizar}
      cobrar={cobrar}
      hrefDeLaFicha="/caja/cuenta-corriente/cliente-1"
      nuevoId={nuevoId}
      esperaEntreVerificacionesMs={10}
      esperaDeLaVistaPreviaMs={0}
    />,
  );
  return { cobrar, previsualizar };
}

const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });
const importes = () => page.getByRole("textbox", { name: "Importe" });

afterEach(() => {
  restaurarConexion();
});

describe("PantallaDeCobranzaACuenta", () => {
  it("muestra el cliente, su saldo y la caja; sin importe no pide vista previa y «Cobrar a cuenta» sale apagado; sin violaciones de accesibilidad", async () => {
    const { previsualizar } = await pantalla();
    await expect.element(page.getByText("Hotel Patagonia S.A.")).toBeVisible();
    await expect.element(page.getByText("$ 2.000,00", { exact: true })).toBeVisible();
    await expect.element(page.getByText("$ 98.000,00", { exact: true })).toBeVisible();
    await expect
      .element(page.getByRole("combobox", { name: "Caja donde entra el cobro" }))
      .toHaveValue("caja-1");
    await expect
      .element(page.getByText("Este cobro entra en la caja del 14/12/2026."))
      .toBeVisible();
    await expect.element(boton("Cobrar a cuenta")).toBeDisabled();
    expect(previsualizar).not.toHaveBeenCalled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("al escribir el importe, el reparto es el del servidor (con el nombre de cada deuda) y lo que queda a favor", async () => {
    const { previsualizar } = await pantalla();
    await userEvent.fill(importes(), "2500");
    await expect.element(page.getByText("1041 · Salón · 02/12/2026")).toBeVisible();
    await expect.element(page.getByText("1057 · Salón · 09/12/2026")).toBeVisible();
    await expect.element(page.getByText("$ 500,00", { exact: true })).toBeVisible();
    expect(previsualizar).toHaveBeenLastCalledWith({ clienteId: "cliente-1", monto: "2500.00" });
    await expect.element(boton("Cobrar $ 2.500,00")).toBeEnabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("en el celular el reparto se desliza solo, no la página, y la zona recibe el foco con su título como nombre", async () => {
    await page.viewport(390, 844);
    await pantalla();
    await userEvent.fill(importes(), "2500");
    const zona = page.getByRole("region", { name: textosDeCobranzaACuenta().reparto });
    await expect.element(zona).toHaveAttribute("tabindex", "0");
    expect(getComputedStyle(zona.element()).overflowX).toBe("auto");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("con dos medios manda un cobro por fila (solo el monto), un doble toque manda UN pedido y el recibo muestra cada medio", async () => {
    const { cobrar } = await pantalla();
    await userEvent.fill(importes(), "1500");
    tocar(boton("Agregar otro medio"));
    await userEvent.fill(importes().nth(1), "1000");
    await userEvent.selectOptions(
      page.getByRole("combobox", { name: "Cuenta de cobro" }),
      "c-banco",
    );
    await expect.element(boton("Cobrar $ 2.500,00")).toBeEnabled();
    await userEvent.dblClick(boton("Cobrar $ 2.500,00"));
    await expect.element(page.getByText("Cobro registrado", { exact: true })).toBeVisible();
    expect(cobrar).toHaveBeenCalledTimes(1);
    const { claveIdempotencia, ...resto } = cobrar.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(typeof claveIdempotencia).toBe("string");
    expect(resto).toEqual({
      clienteId: "cliente-1",
      cajaId: "caja-1",
      cobros: [
        { medioDePagoId: "m-efectivo", cuentaDeCobroId: null, monto: "1500.00" },
        { medioDePagoId: "m-transferencia", cuentaDeCobroId: "c-banco", monto: "1000.00" },
      ],
    });
    await expect.element(page.getByText("Efectivo $ 1.500,00")).toBeVisible();
    await expect.element(page.getByText("Transferencia · Banco 1 $ 1.000,00")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin permiso o sin caja abierta hoy, «Cobrar» queda apagado y no se manda nada", async () => {
    const sinPermiso = await pantalla({ puedeCobrar: false });
    await userEvent.fill(importes(), "100");
    await expect.element(boton("Cobrar $ 100,00")).toBeDisabled();
    expect(sinPermiso.cobrar).not.toHaveBeenCalled();
  });

  it("sin caja abierta hoy avisa y no ofrece cajas", async () => {
    const { cobrar } = await pantalla({
      hoja: { ...HOJA, jornadaActual: { fechaDeNegocio: "2026-12-14", estado: "EN_AUDITORIA" } },
    });
    await expect.element(page.getByText(/Sin caja abierta hoy no se puede cobrar/)).toBeVisible();
    expect(
      page.getByRole("combobox", { name: "Caja donde entra el cobro" }).elements(),
    ).toHaveLength(0);
    expect(cobrar).not.toHaveBeenCalled();
  });

  it("un rechazo del servidor muestra el genérico y deja corregir", async () => {
    await pantalla({
      cobrar: () =>
        Promise.resolve({ ok: false, error: errorDeCodigo("CAJA_ACCION_NO_PERMITIDA") }),
    });
    await userEvent.fill(importes(), "100");
    tocar(boton("Cobrar $ 100,00"));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
  });
});

describe("modelo de «Cobrar a cuenta»", () => {
  it("el total suma en centavos exactos y es nulo con alguna fila inválida", () => {
    const fila = (importe: string, clave = importe) => ({
      clave,
      medioId: "m-efectivo",
      cuentaId: "",
      importe,
      tocado: true,
      datos: { cupon: "", ultimos4: "", marca: "", cuotas: "", dni: "" },
    });
    expect(totalDeLosPagos([fila("0.10"), fila("0.20", "b")])).toBe("0.30");
    expect(totalDeLosPagos([fila("0.10"), fila("", "b")])).toBeNull();
    expect(totalDeLosPagos([])).toBeNull();
    expect(
      pedidoDeCobranzaACuenta({
        clave: "k",
        hoja: HOJA,
        cajaId: "caja-1",
        pagos: [{ ...fila("1.00"), medioId: "otro" }],
      }),
    ).toBeNull();
  });
});
