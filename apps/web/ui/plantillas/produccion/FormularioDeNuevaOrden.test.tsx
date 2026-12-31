import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { FormularioDeNuevaOrden } from "./FormularioDeNuevaOrden.cliente";

/**
 * «Nueva orden» de producción en Chromium (maqueta `produccion.html`): el producto y la cantidad, «Abrir orden» que espera lo necesario y el permiso, el doble toque manda un solo envío, los nombres de campo son
 * los que espera el servidor (y no hay otros: ni depósito, ni unidad), y tras el aviso de faltante el botón pasa a «Producir igual» y reenvía confirmando; cambiar un dato descarta la confirmación. Las reglas de la
 * cantidad, el permiso y el stock las prueba el servidor.
 */
const TEXTOS = {
  producto: "Producto",
  cantidad: "Cantidad a producir",
  vence: "Vence",
  abrir: "Abrir orden",
  producirIgual: "Producir igual",
  cancelar: "Cancelar",
  noSe: "No sé",
};
const PRODUCTOS = [
  { valor: "p1", etiqueta: "Masa (Kilogramo)", conciliacion: null },
  { valor: "p2", etiqueta: "Pan (Unidad)", conciliacion: null },
];
const PREGUNTA = "¿Cuánto queda de Escabeche?";
const CON_SALDO = [
  { valor: "p1", etiqueta: "Masa (Kilogramo)", conciliacion: null },
  {
    valor: "p3",
    etiqueta: "Escabeche (Gramo)",
    conciliacion: {
      pregunta: PREGUNTA,
      unidad: "g",
      saldoTeorico: "Según los registros, deberían quedar 25 g.",
    },
  },
];
const ok: AccionDeFormulario = () => Promise.resolve({ error: null });
const formulario = (
  accion: AccionDeFormulario = ok,
  puedeEnviar = true,
  productos: typeof PRODUCTOS | typeof CON_SALDO = PRODUCTOS,
  pideVencimiento = true,
) => (
  <FormularioDeNuevaOrden
    accion={accion}
    textos={TEXTOS}
    productos={productos}
    hrefDeCancelar="/catalogo/produccion"
    puedeEnviar={puedeEnviar}
    pideVencimiento={pideVencimiento}
  />
);

describe("FormularioDeNuevaOrden", () => {
  it("con la función de lotes apagada no pide «Vence» (DEC-STK-043) y no lo manda", async () => {
    const accion = vi.fn((_previo: unknown, datos: FormData) => {
      void datos;
      return Promise.resolve({ error: null });
    });
    await render(formulario(accion, true, PRODUCTOS, false));
    expect(page.getByLabelText("Vence").query()).toBeNull();
    await userEvent.selectOptions(page.getByLabelText("Producto"), "p1");
    await userEvent.fill(page.getByLabelText("Cantidad a producir"), "2");
    await userEvent.click(page.getByRole("button", { name: TEXTOS.abrir }));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    expect(accion.mock.calls[0]![1].has("vence")).toBe(false);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("lleva el producto (con su unidad) y la cantidad, «Cancelar» vuelve a la lista y es accesible", async () => {
    await render(formulario());
    await expect.element(page.getByLabelText("Producto")).toBeVisible();
    await expect.element(page.getByLabelText("Cantidad a producir")).toBeVisible();
    await expect
      .element(page.getByRole("option", { name: "Masa (Kilogramo)" }))
      .toBeInTheDocument();
    await expect
      .element(page.getByRole("link", { name: "Cancelar" }))
      .toHaveAttribute("href", "/catalogo/produccion");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("«Abrir orden» espera la cantidad y el permiso", async () => {
    const accion = vi.fn(ok);
    await render(formulario(accion));
    await expect.element(page.getByRole("button", { name: "Abrir orden" })).toBeDisabled();
    await userEvent.fill(page.getByLabelText("Cantidad a producir"), "2");
    await expect.element(page.getByRole("button", { name: "Abrir orden" })).toBeEnabled();
  });

  it("sin permiso, «Abrir orden» sale apagado y no envía", async () => {
    const accion = vi.fn(ok);
    await render(formulario(accion, false));
    await userEvent.fill(page.getByLabelText("Cantidad a producir"), "2");
    const abrir = page.getByRole("button", { name: "Abrir orden" });
    await expect.element(abrir).toBeDisabled();
    tocar(abrir);
    expect(accion).not.toHaveBeenCalled();
  });

  it("manda solo el producto y la cantidad con los nombres del servidor, y el doble toque dispara un solo envío", async () => {
    let liberar: () => void = () => undefined;
    const accion = vi.fn(async (_previo: unknown, datos: FormData) => {
      void datos;
      await new Promise<void>((r) => {
        liberar = r;
      });
      return { error: null };
    });
    await render(formulario(accion));
    await userEvent.selectOptions(page.getByLabelText("Producto"), "p2");
    await userEvent.fill(page.getByLabelText("Cantidad a producir"), "16,5");
    const abrir = page.getByRole("button", { name: "Abrir orden" });
    tocar(abrir);
    await expect.element(abrir).toHaveAttribute("aria-busy", "true");
    tocar(abrir);
    tocar(abrir);
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    liberar();
    await expect.element(abrir).not.toHaveAttribute("aria-busy", "true");
    expect(accion).toHaveBeenCalledTimes(1);
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect(Object.fromEntries(datos.entries())).toEqual({
      productoId: "p2",
      cantidad: "16.5",
      vence: "",
    });
  });

  it("lleva el vencimiento que se cargó (DEC-PRO-107: la tanda entra al abrir) con el nombre que espera el servidor", async () => {
    const accion = vi.fn(ok);
    await render(formulario(accion));
    await userEvent.fill(page.getByLabelText("Cantidad a producir"), "2000");
    await userEvent.fill(page.getByLabelText("Vence"), "2027-03-01");
    tocar(page.getByRole("button", { name: "Abrir orden" }));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect(Object.fromEntries(datos.entries())).toEqual({
      productoId: "p1",
      cantidad: "2000",
      vence: "2027-03-01",
    });
  });

  it("tras el aviso de faltante el botón pasa a «Producir igual» y reenvía confirmando", async () => {
    const aviso = { error: errorDeCodigo("STOCK_CONTROL_AVISA") };
    const accion = vi.fn((_previo: unknown, datos: FormData) => {
      void datos;
      return Promise.resolve(accion.mock.calls.length === 1 ? aviso : { error: null });
    });
    await render(formulario(accion));
    await userEvent.fill(page.getByLabelText("Cantidad a producir"), "16");
    tocar(page.getByRole("button", { name: "Abrir orden" }));
    await expect.element(page.getByText("Va a quedar en negativo. ¿Confirmás?")).toBeVisible();
    expect(accion.mock.calls[0]?.[1].get("confirmar")).toBeNull();
    const igual = page.getByRole("button", { name: "Producir igual" });
    await expect.element(igual).toBeVisible();
    tocar(igual);
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(2));
    expect(accion.mock.calls[1]?.[1].get("confirmar")).toBe("1");
  });

  it("si después del aviso cambia la cantidad o el producto, vuelve «Abrir orden» y el reenvío ya no confirma", async () => {
    const aviso = { error: errorDeCodigo("STOCK_CONTROL_AVISA") };
    const accion = vi.fn((_previo: unknown, datos: FormData) => {
      void datos;
      return Promise.resolve(aviso);
    });
    await render(formulario(accion));
    await userEvent.fill(page.getByLabelText("Cantidad a producir"), "16");
    tocar(page.getByRole("button", { name: "Abrir orden" }));
    await expect.element(page.getByRole("button", { name: "Producir igual" })).toBeVisible();
    await userEvent.fill(page.getByLabelText("Cantidad a producir"), "20");
    await expect.element(page.getByRole("button", { name: "Abrir orden" })).toBeVisible();
    tocar(page.getByRole("button", { name: "Abrir orden" }));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(2));
    expect(accion.mock.calls[1]?.[1].get("confirmar")).toBeNull();
    await expect.element(page.getByRole("button", { name: "Producir igual" })).toBeVisible();
    await userEvent.selectOptions(page.getByLabelText("Producto"), "p2");
    await expect.element(page.getByRole("button", { name: "Abrir orden" })).toBeVisible();
  });

  it("otro error (el genérico) no cambia el botón: sigue «Abrir orden»", async () => {
    const accion = vi.fn((_previo: unknown, datos: FormData) => {
      void datos;
      return Promise.resolve({ error: errorDeCodigo("PRODUCCION_ACCION_NO_PERMITIDA") });
    });
    await render(formulario(accion));
    await userEvent.fill(page.getByLabelText("Cantidad a producir"), "16");
    tocar(page.getByRole("button", { name: "Abrir orden" }));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Abrir orden" })).toBeVisible();
    expect(page.getByRole("button", { name: "Producir igual" }).elements()).toHaveLength(0);
  });

  describe("conciliar al reponer", () => {
    it("un producto sin saldo teórico no pregunta nada", async () => {
      await render(formulario());
      expect(page.getByLabelText(PREGUNTA).elements()).toHaveLength(0);
      expect(page.getByRole("button", { name: "No sé" }).elements()).toHaveLength(0);
    });

    it("con saldo teórico pregunta con el producto y lo que dicen los registros, es accesible y «Abrir orden» espera la respuesta", async () => {
      await render(formulario(ok, true, CON_SALDO));
      await userEvent.selectOptions(page.getByLabelText("Producto"), "p3");
      await expect.element(page.getByLabelText(PREGUNTA)).toBeVisible();
      await expect
        .element(page.getByText("Según los registros, deberían quedar 25 g."))
        .toBeVisible();
      await userEvent.fill(page.getByLabelText("Cantidad a producir"), "2000");
      await expect.element(page.getByRole("button", { name: "Abrir orden" })).toBeDisabled();
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    });

    it("manda lo contado con el nombre del servidor, el 0 incluido, y nunca «No sé» a la vez", async () => {
      const accion = vi.fn(ok);
      await render(formulario(accion, true, CON_SALDO));
      await userEvent.selectOptions(page.getByLabelText("Producto"), "p3");
      await userEvent.fill(page.getByLabelText("Cantidad a producir"), "2000");
      await userEvent.fill(page.getByLabelText(PREGUNTA), "0");
      tocar(page.getByRole("button", { name: "Abrir orden" }));
      await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
      const datos = accion.mock.calls[0]?.[1] as FormData;
      expect(Object.fromEntries(datos.entries())).toEqual({
        productoId: "p3",
        cantidad: "2000",
        vence: "",
        cuantoQueda: "0",
      });
    });

    it("«No sé» destraba «Abrir orden», manda noSe y ninguna cantidad", async () => {
      const accion = vi.fn(ok);
      await render(formulario(accion, true, CON_SALDO));
      await userEvent.selectOptions(page.getByLabelText("Producto"), "p3");
      await userEvent.fill(page.getByLabelText("Cantidad a producir"), "2000");
      await userEvent.fill(page.getByLabelText(PREGUNTA), "8");
      tocar(page.getByRole("button", { name: "No sé" }));
      await expect
        .element(page.getByRole("button", { name: "No sé" }))
        .toHaveAttribute("aria-pressed", "true");
      tocar(page.getByRole("button", { name: "Abrir orden" }));
      await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
      const datos = accion.mock.calls[0]?.[1] as FormData;
      expect(Object.fromEntries(datos.entries())).toEqual({
        productoId: "p3",
        cantidad: "2000",
        vence: "",
        noSe: "1",
      });
    });

    it("cambiar de producto descarta la respuesta", async () => {
      const accion = vi.fn(ok);
      await render(formulario(accion, true, CON_SALDO));
      await userEvent.selectOptions(page.getByLabelText("Producto"), "p3");
      tocar(page.getByRole("button", { name: "No sé" }));
      await userEvent.selectOptions(page.getByLabelText("Producto"), "p1");
      await userEvent.selectOptions(page.getByLabelText("Producto"), "p3");
      await expect
        .element(page.getByRole("button", { name: "No sé" }))
        .toHaveAttribute("aria-pressed", "false");
    });
  });
});
