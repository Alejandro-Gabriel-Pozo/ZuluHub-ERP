import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  boton,
  campo,
  enArmazon,
  escribirRenglon,
  servidorFalso,
} from "../../pruebas/ayudas-de-emision";
import { restaurarConexion, tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";

/** «Emitir» una factura a cuenta corriente (0276): el cliente del directorio y el importe a cuenta, y qué viaja en el pedido. El servidor es quien valida. */
afterEach(() => {
  restaurarConexion();
});

async function hastaRevisar(o: Readonly<{ conCliente: boolean }>) {
  const servidor = servidorFalso();
  await render(enArmazon({ emitir: servidor.emitir }));
  await userEvent.click(page.getByRole("checkbox", { name: /^cuenta corriente$/i }));
  if (o.conCliente) {
    await userEvent.fill(page.getByRole("textbox", { name: "Cliente" }), "agencia");
    await userEvent.selectOptions(
      page.getByRole("combobox", { name: /^cuenta corriente$/i }),
      "cliente-1",
    );
  }
  await userEvent.click(boton("Siguiente"));
  await escribirRenglon(1, { descripcion: "Alojamiento", precio: "1000", iva: "21" });
  await userEvent.click(boton("Siguiente"));
  return servidor;
}

const emitir = () => boton("Emitir factura");
const importe = () => campo("Importe a cuenta corriente");

describe("PantallaDeEmitirFactura a cuenta corriente", () => {
  it("con cliente: el importe arranca en el total y, sin tocarlo, viaja solo el cliente; un doble toque manda un pedido", async () => {
    const servidor = await hastaRevisar({ conCliente: true });
    await expect.element(importe()).toHaveValue("1.000,00");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.dblClick(emitir());
    await vi.waitFor(() => {
      expect(servidor.pedidos).toHaveLength(1);
    });
    expect(servidor.pedidos[0]).toMatchObject({ receptorParteId: "cliente-1" });
    expect(servidor.pedidos[0]).not.toHaveProperty("importeACuenta");
  });

  it("un importe menor viaja; mayor que el total o cero se marca y «Emitir factura» queda apagado", async () => {
    const servidor = await hastaRevisar({ conCliente: true });
    for (const malo of ["1000,01", "0"]) {
      await userEvent.fill(importe(), malo);
      await expect.element(emitir()).toBeDisabled();
    }
    await userEvent.fill(importe(), "400");
    tocar(emitir());
    await vi.waitFor(() => {
      expect(servidor.pedidos).toHaveLength(1);
    });
    expect(servidor.pedidos[0]).toMatchObject({
      receptorParteId: "cliente-1",
      importeACuenta: "400.00",
    });
  });

  it("«Revisar» dice a la cuenta de quién va; sin cuenta habilitada se avisa y sin red se dice", async () => {
    await render(
      enArmazon({
        directorio: {
          buscar: (escrito) =>
            escrito === "caida"
              ? Promise.reject(new Error("sin red"))
              : Promise.resolve({
                  ok: true,
                  dato: [{ id: "cliente-2", nombre: "Agencia Norte", documento: "30712345679" }],
                }),
          cuentas: [],
        },
      }),
    );
    await userEvent.click(page.getByRole("checkbox", { name: /^cuenta corriente$/i }));
    const busqueda = page.getByRole("textbox", { name: "Cliente" });
    await userEvent.fill(busqueda, "caida");
    await expect.element(page.getByRole("alert").first()).toBeVisible();
    await userEvent.fill(busqueda, "agencia");
    await userEvent.selectOptions(
      page.getByRole("combobox", { name: /^cuenta corriente$/i }),
      "cliente-2",
    );
    const aviso = page.getByText(/no tiene cuenta corriente habilitada/);
    await expect.element(aviso).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.click(boton("Siguiente"));
    await escribirRenglon(1, { descripcion: "Alojamiento", precio: "1000", iva: "21" });
    await userEvent.click(boton("Siguiente"));
    const tarjeta = page.getByRole("region", { name: /^cuenta corriente$/i });
    await expect.element(tarjeta.getByText("Agencia Norte · 30712345679")).toBeVisible();
    await expect.element(aviso).toBeVisible();
  });

  it("con la carga a cuenta apagada para la empresa no se ofrece cliente ni importe", async () => {
    await render(enArmazon({ directorio: null }));
    const aviso = () => page.getByText("Esta factura no suma deuda en la cuenta del cliente.");
    expect(aviso().query()).toBeNull();
    await userEvent.click(page.getByRole("checkbox", { name: /^cuenta corriente$/i }));
    expect(page.getByRole("textbox", { name: "Cliente" }).query()).toBeNull();
    // DEC-CCL-047: sin fecha de corte se avisa y se deja seguir.
    await expect.element(aviso()).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Siguiente" })).toBeEnabled();
  });

  it("sin elegir cliente no se pide importe ni viaja nada de la cuenta", async () => {
    const servidor = await hastaRevisar({ conCliente: false });
    expect(importe().query()).toBeNull();
    tocar(emitir());
    await vi.waitFor(() => {
      expect(servidor.pedidos).toHaveLength(1);
    });
    expect(servidor.pedidos[0]).not.toHaveProperty("receptorParteId");
  });

  it("sin fecha de corte, «Revisar» lo vuelve a avisar donde se toca «Emitir factura»", async () => {
    const servidor = servidorFalso();
    await render(enArmazon({ emitir: servidor.emitir, directorio: null }));
    await userEvent.click(page.getByRole("checkbox", { name: /^cuenta corriente$/i }));
    await userEvent.click(boton("Siguiente"));
    await escribirRenglon(1, { descripcion: "Alojamiento", precio: "1000", iva: "21" });
    await userEvent.click(boton("Siguiente"));
    await expect
      .element(page.getByText("Esta factura no suma deuda en la cuenta del cliente."))
      .toBeVisible();
    await expect.element(boton("Emitir factura")).toBeEnabled();
  });
});
