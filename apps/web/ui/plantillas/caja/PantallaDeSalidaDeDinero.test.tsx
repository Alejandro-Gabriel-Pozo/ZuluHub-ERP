import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { GENERICO, INESPERADO } from "./ayudas-de-pruebas";
import { PantallaDeSalidaDeDinero } from "./PantallaDeSalidaDeDinero";

/**
 * La pantalla «Salida de dinero» en Chromium (maqueta M2 `salida-de-dinero.html`): sin caja abierta el aviso con «Abrir caja»; el formulario manda su pedido con una clave y SIN empresa ni sucursal; el doble
 * toque es una sola salida; sin respuesta reintenta con la MISMA clave; el rechazo del servidor sale como el genérico; la salida registrada ofrece «Anular» con su motivo y queda «Anulado». Las acciones van simuladas.
 */
const CATEGORIAS = [
  "RETIRO_DEL_DUENO",
  "GASTO_MENOR",
  "ADELANTO_DE_SUELDO",
  "PROPINA_ENTREGADA",
  "OTRO",
];
const CAJA = { cajaId: "caja-1", nombre: "Caja 1", medioDePagoId: "medio-ef" };
const HECHA = {
  ok: true,
  dato: { movimientoId: "mov-1", yaExistia: false, sinIdentificar: false },
};

function armar() {
  const registrar = vi.fn<(pedido: unknown) => Promise<unknown>>(() => Promise.resolve(HECHA));
  const anular = vi.fn<(pedido: unknown) => Promise<unknown>>(() =>
    Promise.resolve({ ok: true, dato: { anulacionId: "anul-1", yaExistia: false } }),
  );
  const acciones = {
    registrar: registrar as unknown as (p: unknown) => Promise<never>,
    anular: anular as unknown as (p: unknown) => Promise<never>,
  };
  return { registrar, anular, acciones };
}

const pantalla = (acciones: ReturnType<typeof armar>["acciones"], cajas = [CAJA]) => (
  <PantallaDeSalidaDeDinero cajas={cajas} categorias={CATEGORIAS} acciones={acciones} />
);

async function cargar() {
  await userEvent.selectOptions(page.getByLabelText("Categoría"), "GASTO_MENOR");
  await userEvent.fill(page.getByLabelText("Importe"), "250,50");
  await userEvent.fill(page.getByLabelText("Motivo"), "Compra de hielo");
  await userEvent.fill(page.getByLabelText("Quién recibió"), "Proveedor de ejemplo");
}

describe("pantalla «Salida de dinero»", () => {
  it("sin caja abierta: el aviso «Abrí la caja para cobrar» y «Abrir caja» que lleva a la pantalla Caja; es accesible", async () => {
    await render(pantalla(armar().acciones, []));
    await expect.element(page.getByText("Abrí la caja para cobrar")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Abrir caja" }))
      .toHaveAttribute("href", "/caja");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("con caja abierta: las cinco categorías con su texto, el botón apagado hasta tener lo mínimo; es accesible", async () => {
    await render(pantalla(armar().acciones));
    await expect
      .element(page.getByRole("heading", { name: "Caja 1" }).or(page.getByText("Caja 1")))
      .toBeVisible();
    for (const categoria of [
      "Retiro del dueño",
      "Gasto menor",
      "Adelanto de sueldo",
      "Propina entregada",
      "Otro",
    ]) {
      await expect.element(page.getByRole("option", { name: categoria })).toBeInTheDocument();
    }
    await expect.element(page.getByRole("button", { name: "Registrar salida" })).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("registra con una clave, la caja y el medio; el pedido no trae empresa ni sucursal; el doble toque es una sola salida; muestra «Salida registrada»", async () => {
    const { registrar, acciones } = armar();
    let liberar: () => void = () => undefined;
    registrar.mockImplementation(
      () =>
        new Promise((resolver) => {
          liberar = () => {
            resolver(HECHA);
          };
        }),
    );
    await render(pantalla(acciones));
    await cargar();
    const boton = page.getByRole("button", { name: "Registrar salida" });
    tocar(boton);
    tocar(boton);
    tocar(boton);
    await vi.waitFor(() => {
      expect(registrar).toHaveBeenCalledTimes(1);
    });
    expect(registrar.mock.calls[0]?.[0]).toEqual({
      claveDeIdempotencia: expect.any(String) as string,
      cajaId: "caja-1",
      medioDePagoId: "medio-ef",
      cuentaDeCobroId: null,
      categoria: "GASTO_MENOR",
      importe: "250.50",
      motivo: "Compra de hielo",
      quienRecibio: "Proveedor de ejemplo",
      referencia: "",
    });
    liberar();
    await expect.element(page.getByText("Salida registrada")).toBeVisible();
    await expect.element(page.getByText("$ 250,50")).toBeVisible();
    expect(registrar).toHaveBeenCalledTimes(1);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("si la respuesta no llega, reintenta con la MISMA clave y el mismo pedido", async () => {
    const { registrar, acciones } = armar();
    registrar.mockRejectedValueOnce(new Error("red cortada"));
    await render(pantalla(acciones));
    await cargar();
    tocar(page.getByRole("button", { name: "Registrar salida" }));
    await expect.element(page.getByText("Verificando si se registró…").first()).toBeVisible();
    await vi.waitFor(
      () => {
        expect(registrar).toHaveBeenCalledTimes(2);
      },
      { timeout: 6000 },
    );
    expect(registrar.mock.calls[1]?.[0]).toEqual(registrar.mock.calls[0]?.[0]);
    await expect.element(page.getByText("Salida registrada")).toBeVisible();
  });

  it("el rechazo del servidor sale como el genérico, sin error técnico, y se puede reintentar con otra clave", async () => {
    const { registrar, acciones } = armar();
    registrar.mockResolvedValueOnce(GENERICO);
    await render(pantalla(acciones));
    await cargar();
    tocar(page.getByRole("button", { name: "Registrar salida" }));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    tocar(page.getByRole("button", { name: "Registrar salida" }));
    await vi.waitFor(() => {
      expect(registrar).toHaveBeenCalledTimes(2);
    });
    const [primero, segundo] = registrar.mock.calls.map(
      (c) => c[0] as { claveDeIdempotencia: string },
    );
    expect(segundo?.claveDeIdempotencia).not.toBe(primero?.claveDeIdempotencia);
  });

  it("un resultado inesperado (error interno) no se da por hecho: se reintenta con la misma clave", async () => {
    const { registrar, acciones } = armar();
    registrar.mockResolvedValueOnce(INESPERADO);
    await render(pantalla(acciones));
    await cargar();
    tocar(page.getByRole("button", { name: "Registrar salida" }));
    await vi.waitFor(
      () => {
        expect(registrar).toHaveBeenCalledTimes(2);
      },
      { timeout: 6000 },
    );
    expect(registrar.mock.calls[1]?.[0]).toEqual(registrar.mock.calls[0]?.[0]);
  });

  it("la salida registrada se anula con motivo (clave propia, doble toque = una anulación) y queda «Anulado» sin botón de anular; sin motivo no se envía", async () => {
    const { anular, acciones } = armar();
    await render(pantalla(acciones));
    await cargar();
    tocar(page.getByRole("button", { name: "Registrar salida" }));
    await expect.element(page.getByText("Salida registrada")).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Anular" }));
    const confirmar = page.getByRole("button", { name: "Anular" });
    await expect.element(confirmar).toBeDisabled();
    await userEvent.fill(page.getByLabelText("Motivo"), "Error de carga");
    tocar(confirmar);
    tocar(confirmar);
    await vi.waitFor(() => {
      expect(anular).toHaveBeenCalledTimes(1);
    });
    expect(anular.mock.calls[0]?.[0]).toEqual({
      claveDeIdempotencia: expect.any(String) as string,
      movimientoId: "mov-1",
      motivo: "Error de carga",
    });
    await expect.element(page.getByText("Anulado")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Anular" })).not.toBeInTheDocument();
    expect(anular).toHaveBeenCalledTimes(1);
  });

  it("«Registrar salida» en el resultado vuelve al formulario vacío y la nueva salida lleva otra clave", async () => {
    const { registrar, acciones } = armar();
    await render(pantalla(acciones));
    await cargar();
    tocar(page.getByRole("button", { name: "Registrar salida" }));
    await expect.element(page.getByText("Salida registrada")).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Registrar salida" }));
    await expect.element(page.getByLabelText("Motivo")).toHaveValue("");
    await cargar();
    tocar(page.getByRole("button", { name: "Registrar salida" }));
    await vi.waitFor(() => {
      expect(registrar).toHaveBeenCalledTimes(2);
    });
    const [primero, segundo] = registrar.mock.calls.map(
      (c) => c[0] as { claveDeIdempotencia: string },
    );
    expect(segundo?.claveDeIdempotencia).not.toBe(primero?.claveDeIdempotencia);
  });
});
