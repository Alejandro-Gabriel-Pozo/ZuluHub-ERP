import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { restaurarConexion, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import {
  PantallaDeSaldoInicial,
  type PropsDePantallaDeSaldoInicial,
} from "./PantallaDeSaldoInicial.cliente";

/** «Saldo inicial» (0277) en Chromium: qué pedido sale, el doble toque (un solo envío) y lo que apaga los botones. Lo que valida de verdad lo decide el servidor. */
const refrescar = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: refrescar }) }));
afterEach(() => {
  restaurarConexion();
  refrescar.mockClear();
});

async function pantalla(vigente: PropsDePantallaDeSaldoInicial["vigente"]) {
  const listo = () => Promise.resolve({ ok: true as const, dato: { yaExistia: false } });
  const cargar = vi.fn<PropsDePantallaDeSaldoInicial["cargar"]>(listo);
  const anular = vi.fn<PropsDePantallaDeSaldoInicial["anular"]>(listo);
  await render(
    <PantallaDeSaldoInicial
      clienteId="cliente-1"
      nombre="Agencia Sur S.A."
      vigente={vigente}
      textos={{
        titulo: "Saldo inicial",
        cargar: "Cargar saldo inicial",
        anular: "Anular saldo inicial",
        conCobros: "Este saldo inicial ya tiene cobros.",
        importe: "Importe",
        motivo: "Motivo",
        verCuenta: "Ver cuenta",
      }}
      conexion={{ sinConexion: "Sin conexión", verificando: "Verificando", enviando: "Enviando" }}
      cargar={cargar}
      anular={anular}
      hrefDeLaFicha="/caja/cuenta-corriente/cliente-1"
      esperaEntreVerificacionesMs={10}
    />,
  );
  return { cargar, anular };
}
const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });

describe("PantallaDeSaldoInicial", () => {
  it("cargar: apagado sin importe o con cero; un doble toque manda UN pedido y relee", async () => {
    const { cargar } = await pantalla(null);
    await expect.element(boton("Cargar saldo inicial")).toBeDisabled();
    await userEvent.fill(page.getByRole("textbox", { name: "Importe" }), "0");
    await expect.element(boton("Cargar saldo inicial")).toBeDisabled();
    await userEvent.fill(page.getByRole("textbox", { name: "Importe" }), "1500");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.dblClick(boton("Cargar saldo inicial"));
    await vi.waitFor(() => {
      expect(refrescar).toHaveBeenCalled();
    });
    expect(cargar).toHaveBeenCalledTimes(1);
    expect(cargar.mock.calls[0]?.[0]).toMatchObject({ clienteId: "cliente-1", monto: "1500.00" });
  });

  it("anular pide motivo; con cobros no se ofrece", async () => {
    const { anular } = await pantalla({
      importe: "1500.00",
      fecha: "2026-12-30",
      conCobros: false,
    });
    await expect.element(boton("Anular saldo inicial")).toBeDisabled();
    await userEvent.fill(page.getByRole("textbox", { name: "Motivo" }), "Mal cargado");
    await userEvent.dblClick(boton("Anular saldo inicial"));
    await vi.waitFor(() => {
      expect(anular).toHaveBeenCalledTimes(1);
    });
  });

  it("con cobros aplicados se dice por qué y el botón queda apagado", async () => {
    await pantalla({ importe: "1500.00", fecha: "2026-12-30", conCobros: true });
    await expect.element(page.getByText("Este saldo inicial ya tiene cobros.")).toBeVisible();
    await expect.element(boton("Anular saldo inicial")).toBeDisabled();
  });
});
