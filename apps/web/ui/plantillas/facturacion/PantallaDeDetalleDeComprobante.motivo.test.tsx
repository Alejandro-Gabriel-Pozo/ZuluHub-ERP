import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import "../../pruebas/ayudas";
import { accionDeAnularDelDetalle } from "./modelo-de-anulacion";
import { accionDeImprimirDelDetalle, type DetalleParaMostrar } from "./modelo-del-detalle";
import { PantallaDeDetalleDeComprobante } from "./PantallaDeDetalleDeComprobante";

/**
 * Las acciones del detalle en Chromium, con «Anular» apagado y su motivo real: «Imprimir» no se estira a su alto. Hoy la página no ofrece las dos a la vez («Imprimir» es solo de lo Autorizado y ahí
 * «Anular» está activo): se arman juntas para fijar la regla de la fila.
 */
const detalle: DetalleParaMostrar = {
  tipo: "FACTURA_B",
  estado: "RECHAZADO",
  numero: null,
  fechaEmision: null,
  cae: null,
  caeVence: null,
  importes: { total: "9000.00" },
  renglones: [],
  emisor: { puntoDeVentaNumero: 1 },
  receptor: { nombre: "Panadería Sol SRL", documento: { tipo: "CUIT", numero: "30712345678" } },
  asociado: null,
  motivoDeDescarte: null,
  notasQueLoCitan: [],
  acreditado: "0.00",
  acreditacion: null,
  ultimoIntento: null,
};

afterEach(() => {
  document.documentElement.style.removeProperty("--tipo-familia-cuerpo");
});

describe("«Imprimir» junto a «Anular» apagado", () => {
  it.each(
    [768, 1280].flatMap((ancho) =>
      ["system-ui", '"DejaVu Sans", Verdana, sans-serif'].map((letra) => [ancho, letra] as const),
    ),
  )("a %i px con letra %s mide 48 px de alto", async (ancho, letra) => {
    document.documentElement.style.setProperty("--tipo-familia-cuerpo", letra);
    await page.viewport(ancho, 844);
    const anular = accionDeAnularDelDetalle({}, { ...detalle, id: "c1" }, true);
    const imprimir = accionDeImprimirDelDetalle({}, { id: "c1", estado: "AUTORIZADO" });
    await render(
      <PantallaDeDetalleDeComprobante detalle={detalle} anular={anular} imprimir={imprimir} />,
    );
    await expect
      .element(page.getByText("Solo se anula una factura o una nota de débito Autorizada."))
      .toBeVisible();
    const enlace = document.querySelector("a[href]");
    const boton = page.getByRole("button").element().getBoundingClientRect();
    expect(enlace?.getBoundingClientRect().top).toBe(boton.top);
    expect(enlace?.getBoundingClientRect().height).toBe(48);
  });
});
