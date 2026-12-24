import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { ProveedorDelPermisoDeDevolver } from "../../patrones/PermisoDeDevolver.cliente";
import { ListaDeIngresos } from "./ListaDeIngresos.cliente";
import estilos from "./PantallaDeCaja.module.css";
import type { IngresoListado } from "./modelo-de-ingreso-de-dinero";

/** «Devolver» un ingreso sin el permiso (DEC-PAN-138): apagado y el motivo a la vista, sin tocar nada, en el celular y en la computadora. */
const MOTIVO =
  "No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «Devolver dinero de un cobro».";

const INGRESO = {
  id: "i1",
  importe: { moneda: "ARS", monto: "1000.00" },
  devuelto: { moneda: "ARS", monto: "0.00" },
  concepto: "Seña",
  quienPago: "Pérez",
  anulado: false,
  medios: [],
} as unknown as IngresoListado;

const nunca = () => Promise.reject(new Error("no se llama"));

describe("«Devolver» un ingreso según el permiso", () => {
  it.each([390, 1280])("a %i px: apagado, con el permiso a pedir escrito debajo", async (ancho) => {
    await page.viewport(ancho, 844);
    await render(
      <ProveedorDelPermisoDeDevolver permiso={{ permitida: false, motivo: MOTIVO }}>
        <ListaDeIngresos
          cajaId="c1"
          medios={[]}
          ingresos={[INGRESO]}
          anular={nunca}
          devolver={nunca}
          alCambiar={vi.fn()}
        />
      </ProveedorDelPermisoDeDevolver>,
    );
    await expect.element(page.getByRole("button", { name: "Devolver" })).toBeDisabled();
    await expect.element(page.getByText(MOTIVO)).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Anular" })).toBeEnabled();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  const lista = (ingresos: readonly IngresoListado[]) => (
    <ListaDeIngresos
      cajaId="c1"
      medios={[]}
      ingresos={ingresos}
      anular={nunca}
      devolver={nunca}
      alCambiar={vi.fn()}
    />
  );
  const tres = ["i1", "i2", "i3"].map((id) => ({ ...INGRESO, id }));

  it("tres ingresos y dos cajas: el motivo se ve UNA vez y describe cada «Devolver», sin mover «Anular»", async () => {
    await page.viewport(390, 844);
    await render(
      <ProveedorDelPermisoDeDevolver permiso={{ permitida: false, motivo: MOTIVO }}>
        <section className={estilos["bloque"]}>{lista(tres)}</section>
        <section className={estilos["bloque"]}>{lista([{ ...INGRESO, id: "i4" }])}</section>
      </ProveedorDelPermisoDeDevolver>,
    );
    const botones = page.getByRole("button", { name: "Devolver" });
    expect(botones.elements()).toHaveLength(4);
    for (const boton of botones.elements()) {
      await expect.element(boton).toBeDisabled();
      await expect.element(boton).toHaveAccessibleDescription(MOTIVO);
      const anular = boton.parentElement?.nextElementSibling as HTMLElement;
      expect(anular.getBoundingClientRect().top).toBe(
        (boton.parentElement as HTMLElement).getBoundingClientRect().top,
      );
    }
    const visibles = page
      .getByText(MOTIVO)
      .elements()
      .filter((e) => e.getClientRects().length > 0);
    expect(visibles).toHaveLength(1);
  });

  it("con todos anulados no hay nada que explicar", async () => {
    await render(
      <ProveedorDelPermisoDeDevolver permiso={{ permitida: false, motivo: MOTIVO }}>
        {lista([{ ...INGRESO, anulado: true }])}
      </ProveedorDelPermisoDeDevolver>,
    );
    await expect.element(page.getByText(MOTIVO)).not.toBeInTheDocument();
  });
});
