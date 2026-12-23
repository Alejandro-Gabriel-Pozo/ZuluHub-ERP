import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { page, userEvent } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { GENERICO, INESPERADO } from "./ayudas-de-pruebas";
import { PantallaDeIngresoDeDinero } from "./PantallaDeIngresoDeDinero";

/**
 * «Ingreso de dinero» en Chromium: sin caja abierta el aviso; el pedido lleva su clave y SIN empresa ni sucursal; el doble toque es un ingreso; sin respuesta reintenta con la MISMA clave; sin quién
 * pagó muestra «Sin identificar» con «Confirmar» y «Cancelar»; registrado ofrece «Anular» con su motivo y queda «Anulado». Las acciones van simuladas.
 */
const MEDIOS = [
  { medioDePagoId: "m-ef", tipo: "EFECTIVO", nombre: null, cuentas: [] },
  {
    medioDePagoId: "m-tr",
    tipo: "TRANSFERENCIA",
    nombre: null,
    cuentas: [{ cuentaDeCobroId: "cu-1", nombre: "Banco" }],
  },
];
const CAJA = { cajaId: "caja-1", nombre: "Caja 1" };
const HECHO = {
  ok: true,
  dato: { movimientoDeDineroId: "ing-1", yaExistia: false, sinIdentificar: false },
};
const PIDE_CONFIRMAR = { ok: false, error: errorDeCodigo("CAJA_INGRESO_SIN_IDENTIFICAR") };

function armar() {
  const registrar = vi.fn<(pedido: unknown) => Promise<unknown>>(() => Promise.resolve(HECHO));
  const anular = vi.fn<(pedido: unknown) => Promise<unknown>>(() =>
    Promise.resolve({ ok: true, dato: { yaExistia: false } }),
  );
  const acciones = {
    registrar: registrar as unknown as (p: unknown) => Promise<never>,
    anular: anular as unknown as (p: unknown) => Promise<never>,
  };
  return { registrar, anular, acciones };
}

const pantalla = (acciones: ReturnType<typeof armar>["acciones"], cajas = [CAJA]) => (
  <PantallaDeIngresoDeDinero cajas={cajas} medios={MEDIOS} acciones={acciones} />
);

async function cargar(quien = "Persona de ejemplo") {
  await userEvent.selectOptions(page.getByLabelText("Medio"), "m-tr");
  await userEvent.selectOptions(page.getByLabelText("Cuenta de cobro"), "cu-1");
  await userEvent.fill(page.getByLabelText("Importe"), "250,50");
  await userEvent.fill(page.getByLabelText("Por qué se cobró"), "Seña");
  if (quien !== "") await userEvent.fill(page.getByLabelText("Quién pagó"), quien);
}
const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });

describe("pantalla «Ingreso de dinero»", () => {
  it("sin caja abierta: «Abrí la caja para cobrar» y «Abrir caja»", async () => {
    await render(pantalla(armar().acciones, []));
    await expect.element(page.getByText("Abrí la caja para cobrar")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Abrir caja" }))
      .toHaveAttribute("href", "/caja");
  });

  it("el botón apagado hasta tener medio e importe; el pedido lleva clave y ni empresa ni sucursal; doble toque = una llamada; es accesible", async () => {
    const a = armar();
    await render(pantalla(a.acciones));
    await expect.element(boton("Registrar ingreso")).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await cargar();
    let liberar: () => void = () => undefined;
    a.registrar.mockImplementationOnce(
      () =>
        new Promise((resolver) => {
          liberar = () => {
            resolver(HECHO);
          };
        }),
    );
    const enviar = boton("Registrar ingreso");
    tocar(enviar);
    tocar(enviar);
    tocar(enviar);
    await vi.waitFor(() => {
      expect(a.registrar).toHaveBeenCalledTimes(1);
    });
    liberar();
    await expect.element(page.getByText("Ingreso registrado")).toBeVisible();
    expect(a.registrar).toHaveBeenCalledTimes(1);
    const pedido = a.registrar.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(pedido).toMatchObject({
      cajaId: "caja-1",
      medioDePagoId: "m-tr",
      cuentaDeCobroId: "cu-1",
      importe: "250.50",
      concepto: "Seña",
      quienPago: "Persona de ejemplo",
      confirmaSinIdentificar: false,
    });
    expect(String(pedido["claveDeIdempotencia"]).length).toBeGreaterThanOrEqual(16);
    expect(Object.keys(pedido)).not.toContain("sucursalId");
    expect(Object.keys(pedido)).not.toContain("empresaId");
    await expect.element(page.getByText("Transferencia · Banco")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("un resultado inesperado no se da por hecho: se reintenta con el mismo pedido y la misma clave", async () => {
    const a = armar();
    a.registrar.mockResolvedValueOnce(INESPERADO);
    await render(pantalla(a.acciones));
    await cargar();
    tocar(boton("Registrar ingreso"));
    await vi.waitFor(
      () => {
        expect(a.registrar).toHaveBeenCalledTimes(2);
      },
      { timeout: 6000 },
    );
    expect(a.registrar.mock.calls[1]?.[0]).toEqual(a.registrar.mock.calls[0]?.[0]);
  });

  it("un rechazo del servidor sale como el genérico", async () => {
    const a = armar();
    a.registrar.mockResolvedValueOnce(GENERICO);
    await render(pantalla(a.acciones));
    await cargar();
    tocar(boton("Registrar ingreso"));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
  });

  it("sin quién pagó: «Sin identificar» y «Confirmar» manda el mismo pedido confirmado", async () => {
    const a = armar();
    a.registrar.mockResolvedValueOnce(PIDE_CONFIRMAR);
    a.registrar.mockResolvedValueOnce({
      ok: true,
      dato: { movimientoDeDineroId: "ing-2", yaExistia: false, sinIdentificar: true },
    });
    await render(pantalla(a.acciones));
    await cargar("");
    tocar(boton("Registrar ingreso"));
    await expect.element(page.getByText("Sin identificar")).toBeVisible();
    await expect.element(boton("Cancelar")).toBeVisible();
    tocar(boton("Confirmar"));
    await expect.element(page.getByText("Ingreso registrado")).toBeVisible();
    expect(a.registrar.mock.calls[1]?.[0]).toMatchObject({ confirmaSinIdentificar: true });
    await expect.element(page.getByText("Sin identificar")).toBeVisible();
  });

  it("sin quién pagó, «Cancelar» vacía el formulario y no manda nada más", async () => {
    const a = armar();
    a.registrar.mockResolvedValueOnce(PIDE_CONFIRMAR);
    await render(pantalla(a.acciones));
    await cargar("");
    tocar(boton("Registrar ingreso"));
    await expect.element(page.getByText("Sin identificar")).toBeVisible();
    tocar(boton("Cancelar"));
    await expect.element(boton("Registrar ingreso")).toBeDisabled();
    await expect.element(page.getByLabelText("Importe")).toHaveValue("");
    expect(a.registrar).toHaveBeenCalledTimes(1);
  });

  it("registrado: «Anular» pide motivo, un doble toque es una anulación y queda «Anulado»; después otro ingreso arranca vacío", async () => {
    const a = armar();
    await render(pantalla(a.acciones));
    await cargar();
    tocar(boton("Registrar ingreso"));
    await expect.element(page.getByText("Ingreso registrado")).toBeVisible();
    tocar(boton("Anular"));
    await expect.element(boton("Anular")).toBeDisabled();
    await userEvent.fill(page.getByLabelText("Motivo"), "Error de carga");
    let liberar: () => void = () => undefined;
    a.anular.mockImplementationOnce(
      () =>
        new Promise((resolver) => {
          liberar = () => {
            resolver({ ok: true, dato: { yaExistia: false } });
          };
        }),
    );
    const anular = boton("Anular");
    tocar(anular);
    tocar(anular);
    await vi.waitFor(() => {
      expect(a.anular).toHaveBeenCalledTimes(1);
    });
    liberar();
    await expect.element(page.getByText("Anulado", { exact: true })).toBeVisible();
    expect(a.anular).toHaveBeenCalledTimes(1);
    expect(a.anular.mock.calls[0]?.[0]).toMatchObject({
      movimientoDeDineroId: "ing-1",
      motivo: "Error de carga",
    });
    tocar(boton("Registrar ingreso"));
    await expect.element(page.getByLabelText("Importe")).toHaveValue("");
  });
});
