import { useState } from "react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { ClienteYTickets } from "./ClienteYTickets.cliente";
import { loQueSeSuma, type ClienteParaElegir } from "./modelo-de-cliente-y-tickets";
import { textosDeLaCargaDeComprobante } from "./textos-de-la-carga-de-comprobante";

/** El campo «Cliente» y la pregunta de los tickets en Chromium: nada viene elegido, qué viaja en el formulario y lo que se suma. Datos inventados. */
const textos = textosDeLaCargaDeComprobante().clienteYTickets;
const CLIENTE = { id: "c1", nombre: "Organismo Inventado", documento: "30000000007" };
const TICKETS = [
  { id: "t1", numero: 7, fecha: "2026-12-01", importe: "300.00" },
  { id: "t2", numero: 8, fecha: "2026-12-02", importe: "200.00" },
];
const buscarClientes = () => Promise.resolve({ error: null, clientes: [CLIENTE] });
const conTickets = () => Promise.resolve({ error: null, tickets: TICKETS });
const sinTickets = () => Promise.resolve({ error: null, tickets: [] });

function Escenario({
  buscarTickets = conTickets,
  factura = true,
}: Readonly<{ buscarTickets?: typeof conTickets; factura?: boolean }>) {
  const [elegido, setElegido] = useState<ClienteParaElegir | null>(null);
  return (
    <form aria-label="carga">
      <ClienteYTickets
        buscarClientes={buscarClientes}
        buscarTickets={buscarTickets}
        elegido={elegido}
        alElegir={setElegido}
        fecha="2026-12-09"
        total="1210.00"
        conTickets={factura}
        textos={textos}
      />
    </form>
  );
}
const viaja = (nombre: string) =>
  new FormData(document.querySelector("form") as HTMLFormElement).getAll(nombre);
const elegirElCliente = async () => {
  await userEvent.click(page.getByRole("radio", { name: "Organismo Inventado · 30000000007" }));
};

describe("el campo «Cliente» y los tickets sin facturar", () => {
  it("elegir el cliente muestra la pregunta sin nada elegido; incluir tickets calcula lo que se suma", async () => {
    await render(<Escenario />);
    await elegirElCliente();
    await expect.element(page.getByText("Este cliente tiene tickets sin facturar")).toBeVisible();
    await expect.element(page.getByText("Ticket N.º 7 · 01/12/2026 · $ 300,00")).toBeVisible();
    expect(viaja("cliente")).toEqual(["c1"]);
    expect(viaja("eleccionDeTickets")).toEqual([]);
    expect(await violacionesDeAccesibilidad()).toEqual([]);

    await userEvent.click(page.getByRole("radio", { name: "La factura incluye estos tickets" }));
    await userEvent.click(page.getByLabelText("Ticket N.º 7 · 01/12/2026 · $ 300,00"));
    expect(viaja("eleccionDeTickets")).toEqual(["INCLUYE"]);
    expect(viaja("ticket")).toEqual(["t1"]);
    await expect.element(page.getByText("Se suma a la cuenta: $ 910,00")).toBeVisible();

    await userEvent.click(page.getByRole("radio", { name: "Es deuda nueva" }));
    expect(viaja("ticket")).toEqual([]);
    await expect.element(page.getByText("Se suma a la cuenta: $ 1.210,00")).toBeVisible();
  });

  it("sin tickets no pregunta, y en una nota tampoco; «Quitar» saca el cliente", async () => {
    await render(<Escenario buscarTickets={sinTickets} />);
    await elegirElCliente();
    await expect.element(page.getByText("Es deuda nueva")).not.toBeInTheDocument();
    tocar(page.getByRole("button", { name: "Quitar" }));
    await expect.poll(() => viaja("cliente")).toEqual([""]);
  });

  it("en una nota no se piden tickets", async () => {
    await render(<Escenario factura={false} />);
    await elegirElCliente();
    await expect.element(page.getByText("Es deuda nueva")).not.toBeInTheDocument();
  });

  it("lo que se suma es exacto en centavos y no queda negativo", () => {
    expect(loQueSeSuma("1210.00", TICKETS)).toBe("710.00");
    expect(loQueSeSuma("400.00", TICKETS)).toBeNull();
    expect(loQueSeSuma("", [])).toBeNull();
  });
});
