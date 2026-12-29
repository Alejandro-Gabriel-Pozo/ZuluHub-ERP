import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  SelectorDePuntoDeVenta,
  type AccionesDePuntoDeVenta,
} from "./SelectorDePuntoDeVenta.cliente";

const TEXTOS = {
  puntoDeVenta: "Punto de venta",
  sinElegir: "Sin elegir",
  darDeAltaOtroPuntoDeVenta: "+ Dar de alta otro",
  agregarPuntoDeVenta: "Agregar punto de venta",
};

function Pantalla({ acciones }: Readonly<{ acciones: AccionesDePuntoDeVenta }>) {
  const [valor, setValor] = useState("");
  const [proveedor, setProveedor] = useState("a");
  return (
    <>
      <SelectorDePuntoDeVenta
        acciones={acciones}
        proveedorId={proveedor}
        valor={valor}
        alCambiar={setValor}
        textos={TEXTOS}
        deshabilitado={false}
      />
      <output>{valor}</output>
      <button
        type="button"
        onClick={() => {
          setProveedor("b");
        }}
      >
        otro proveedor
      </button>
    </>
  );
}

const servidor = (puedeDarDeAlta: boolean) => ({
  cargar: vi.fn((id: string) =>
    Promise.resolve({
      ok: true as const,
      dato: { puntos: id === "a" ? [3, 4] : [9], puedeDarDeAlta },
    }),
  ),
  darDeAlta: vi.fn(
    () =>
      new Promise<{ ok: true; dato: { yaEstaba: boolean } }>((resolver) =>
        setTimeout(() => {
          resolver({ ok: true, dato: { yaEstaba: false } });
        }, 60),
      ),
  ),
});

const selector = () => page.getByRole("combobox", { name: "Punto de venta" });

describe("SelectorDePuntoDeVenta (DEC-COM-288)", () => {
  it("nada viene elegido, se elige entre los de la ficha y con otro proveedor el elegido se descarta", async () => {
    await render(<Pantalla acciones={servidor(false)} />);
    await expect.element(selector()).toBeEnabled();
    await expect.element(selector()).toHaveValue("");
    expect(selector().element().textContent).toContain("00003");
    expect(selector().element().textContent).not.toContain("Dar de alta");
    await userEvent.selectOptions(selector(), "4");
    await expect.element(page.getByRole("status")).toHaveTextContent("4");
    await page.getByRole("button", { name: "otro proveedor" }).click();
    await expect.element(page.getByRole("status")).toHaveTextContent("");
  });

  it("con permiso se da de alta otro: un doble toque es UN alta y queda elegido", async () => {
    const acciones = servidor(true);
    await render(<Pantalla acciones={acciones} />);
    await userEvent.selectOptions(selector(), "+ Dar de alta otro");
    await userEvent.fill(page.getByRole("textbox", { name: "Punto de venta" }), "12");
    const agregar = page.getByRole("button", { name: "Agregar punto de venta" });
    const boton = agregar.element() as HTMLButtonElement;
    boton.click();
    boton.click();
    await expect.element(page.getByRole("status")).toHaveTextContent("12");
    await expect.element(selector()).toHaveValue("12");
    expect(acciones.darDeAlta).toHaveBeenCalledTimes(1);
    expect(acciones.darDeAlta).toHaveBeenCalledWith("a", 12);
  });
});
