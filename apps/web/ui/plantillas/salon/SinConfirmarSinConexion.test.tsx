import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  restaurarConexion,
  simularConexion,
  violacionesDeAccesibilidad,
} from "../../pruebas/ayudas";
import { anotarPendiente, declararDuenio } from "../../patrones/pendientes-de-confirmar";
import { AccionesDeLaMesa } from "./AccionesDeLaMesa.cliente";
import { CuentasDeLaMesaDividida } from "./CuentasDeLaMesaDividida.cliente";
import type { CuentaHijaArmada } from "./modelo-de-dividir";

/**
 * «Sin confirmar» en la mesa sin conexión (DEC-VEN-171). Previene: que tocarlo lleve a la página de error del navegador y se pierda lo sin confirmar.
 */
const sinConfirmar = (id: string) => {
  anotarPendiente({
    id,
    llave: "yo:mesa:m1",
    operacion: "cobro",
    clave: "k",
    pedido: {},
    mandar: vi.fn(),
    rotulo: "Cobrar",
    total: "800.00",
  });
};
const boton = () => page.getByRole("button", { name: "Sin confirmar", exact: true });

let persona = 0;
afterEach(async () => {
  await cleanup();
  restaurarConexion();
  declararDuenio(`otra-${String(++persona)}`);
});

async function seApagaSinConexion(alCobrar: () => void) {
  await expect.element(boton()).toBeEnabled();
  simularConexion(false);
  await expect.element(boton()).toBeDisabled();
  expect(await violacionesDeAccesibilidad()).toEqual([]);
  simularConexion(true);
  await userEvent.click(boton());
  expect(alCobrar).toHaveBeenCalledTimes(1);
}

describe("«Sin confirmar» en la mesa sin conexión", () => {
  it("en la mesa de una cuenta se apaga, y al volver la conexión lleva a la hoja", async () => {
    sinConfirmar("c1");
    const alCobrar = vi.fn();
    await render(
      <AccionesDeLaMesa
        textos={{
          cobrar: "Cobrar",
          enviarAntesDeCobrar: "Enviá antes.",
          pedirAntesDeCobrar: "Pedí antes.",
          liberar: "Liberar mesa",
          cambiarDeMesa: "Cambiar de mesa",
        }}
        ocupado={false}
        puedeCobrar
        cobrarApagado={false}
        faltaEnviar={false}
        faltaPedir={false}
        cuentaId="c1"
        alCobrar={alCobrar}
        sinPlatos={false}
        alLiberar={vi.fn()}
        puedeCambiarDeMesa={false}
        alCambiarDeMesa={vi.fn()}
      />,
    );
    await seApagaSinConexion(alCobrar);
  });

  it("en una mesa dividida, lo mismo en la cuenta que quedó sin confirmar", async () => {
    sinConfirmar("c2");
    const alCobrar = vi.fn();
    const cuenta: CuentaHijaArmada = {
      cuentaId: "c2",
      titulo: "Cuenta 2",
      importe: "$ 800,00",
      totalACobrar: { moneda: "ARS", monto: "800.00" },
      cobrada: false,
      grupos: [],
      hayParaEnviar: false,
      hayEnEspera: false,
      cobrable: true,
      platos: [],
    };
    await render(
      <CuentasDeLaMesaDividida
        cuentas={[cuenta]}
        textos={{ pendiente: "Pendiente", cobrada: "Cobrada", cobrar: "Cobrar" }}
        puedeCobrar
        enviarAntesDeCobrar="Enviá antes."
        pedirAntesDeCobrar="Pedí antes."
        elegida={null}
        ocupado={false}
        alCobrar={alCobrar}
        imprimir={() => null}
      />,
    );
    await seApagaSinConexion(alCobrar);
  });
});
