import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../../pruebas/ayudas";
import { armarLasExcepciones } from "./modelo-de-excepciones";
import { PantallaDeExcepciones } from "./PantallaDeExcepciones";

const textos = {
  fecha: "Fecha",
  aplicar: "Aplicar filtros",
  articulo: "Artículo",
  deposito: "Depósito",
  existencia: "Existencia",
  vacio: "Sin excepciones en el día",
  platosCompartidos: "Platos compartidos de tickets anulados",
} as const;

const armar = (
  d: Readonly<{ fecha: string; filas: Parameters<typeof armarLasExcepciones>[0]["filas"] }>,
  platosCompartidos: Parameters<typeof armarLasExcepciones>[0]["platosCompartidos"] = [],
) => armarLasExcepciones({ ...d, platosCompartidos }, (numero) => `Ticket N.º ${numero}`, true);

const conFilas = armar({
  fecha: "2026-12-10",
  filas: [
    { movimientoId: "m1", nombre: "Papas", deposito: "Cocina", existenciaResultante: "-2.0000" },
    { movimientoId: "m2", nombre: "Queso", deposito: "Cámara", existenciaResultante: "-0.2500" },
  ],
});

describe("PantallaDeExcepciones", () => {
  it("muestra el día elegido y una tarjeta por artículo con su depósito y su existencia, sin violaciones de accesibilidad", async () => {
    await render(<PantallaDeExcepciones vista={conFilas} textos={textos} />);
    await expect.element(page.getByLabelText("Fecha")).toHaveValue("2026-12-10");
    await expect.element(page.getByText("Papas", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Queso", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Cocina", { exact: true })).toBeVisible();
    await expect.element(page.getByText("-2", { exact: true })).toBeVisible();
    await expect.element(page.getByText("-0,25", { exact: true })).toBeVisible();
    expect(page.getByRole("listitem").elements()).toHaveLength(2);
    expect(page.getByText("Sin excepciones en el día").elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("un día sin excepciones lo dice con su texto y no dibuja una lista vacía", async () => {
    await render(
      <PantallaDeExcepciones vista={armar({ fecha: "2026-12-11", filas: [] })} textos={textos} />,
    );
    await expect.element(page.getByText("Sin excepciones en el día")).toBeVisible();
    expect(page.getByRole("list").elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("lista los platos compartidos de tickets anulados con su producto y su ticket; sin casos no dibuja la sección", async () => {
    await render(<PantallaDeExcepciones vista={conFilas} textos={textos} />);
    expect(page.getByText("Platos compartidos de tickets anulados").elements()).toHaveLength(0);
    await render(
      <PantallaDeExcepciones
        vista={armar({ fecha: "2026-12-11", filas: [] }, [
          { id: "c:r", ticketId: "t1", numero: 12, producto: "Gaseosa" },
        ])}
        textos={textos}
      />,
    );
    await expect
      .element(page.getByRole("heading", { name: "Platos compartidos de tickets anulados" }))
      .toBeVisible();
    await expect.element(page.getByText("Gaseosa", { exact: true })).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Ticket N.º 12" }))
      .toHaveAttribute("href", "/ventas/tickets-del-dia/t1");
    // Sin existencias en negativo pero con casos, el día NO está sin excepciones.
    expect(page.getByText("Sin excepciones en el día").elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("el formulario envía por GET a la pestaña con el nombre «fecha»", async () => {
    await render(<PantallaDeExcepciones vista={conFilas} textos={textos} />);
    const formulario = page
      .getByRole("button", { name: "Aplicar filtros" })
      .element()
      .closest("form");
    expect(formulario?.getAttribute("action")).toBe("/stock/excepciones");
    expect(formulario?.method.toLowerCase()).toBe("get");
    expect(formulario?.querySelector("input[name='fecha']")).not.toBeNull();
  });
});
