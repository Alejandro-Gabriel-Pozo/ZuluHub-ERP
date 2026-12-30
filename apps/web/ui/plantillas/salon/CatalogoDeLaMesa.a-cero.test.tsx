import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { ESPERA_ANTES_DE_CONFIRMAR_MS } from "../../patrones/useEsperaTrasElAviso";
import { type Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { restaurarConexion, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { textosDeCobrar } from "../cobrar/textos-de-cobrar";
import { type CotizacionDeLaVenta } from "../venta/modelo-de-la-cuenta";
import { textosDeLaVenta, type ProductoDeLaVenta } from "../venta/modelo-de-venta-rapida";
import { CatalogoDeLaMesa } from "./CatalogoDeLaMesa.cliente";

/** Un plato a $ 0 en la mesa (DEC-VEN-192): antes de agregarlo se avisa, y lo agregado lleva la confirmación que el servidor exige. */
const producto = (id: string, nombre: string, importe: string): ProductoDeLaVenta => ({
  id,
  nombre,
  codigo: null,
  codigoDeBarras: null,
  seccionId: null,
  unidadDeVentaId: "UNIDAD",
  pasoMinimo: "1.0000",
  porcionesOfrecidas: [],
  variante: null,
  grupos: [],
  precio: { tipo: "BASE", importe },
  familia: null,
  nombreEnLaFamilia: null,
  posicionEnLaFamilia: null,
});
const cotizarEn = (monto: string) => () =>
  Promise.resolve<Respuesta<CotizacionDeLaVenta>>({
    ok: true,
    dato: {
      total: { moneda: "ARS", monto },
      lineas: [{ precioUnitario: { moneda: "ARS", monto }, importe: { moneda: "ARS", monto } }],
    },
  });

async function catalogo(importe: string) {
  const alAgregar = vi.fn();
  await render(
    <CatalogoDeLaMesa
      secciones={[]}
      productos={[producto("p-1", "Cortesía de la casa", importe)]}
      textos={textosDeLaVenta()}
      textosDeCero={textosDeCobrar()}
      cotizar={cotizarEn(importe)}
      ocupado={false}
      alAgregar={alAgregar}
    />,
  );
  await userEvent.click(page.getByRole("button", { name: /Cortesía de la casa/ }));
  await userEvent.click(page.getByRole("button", { name: /^Agregar( ·|$)/ }));
  return alAgregar;
}
const confirmar = () => page.getByRole("button", { name: "Confirmar", exact: true });

afterEach(() => {
  restaurarConexion();
});

describe("CatalogoDeLaMesa: un plato a $ 0", () => {
  it("avisa antes de agregar y, con doble toque en «Confirmar», agrega una vez con la confirmación", async () => {
    const alAgregar = await catalogo("0.00");
    await expect.element(confirmar()).toBeVisible();
    expect(alAgregar).not.toHaveBeenCalled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    // El toque rápido de quien venía tocando «Agregar» no confirma lo que nadie leyó.
    await userEvent.click(confirmar());
    expect(alAgregar).not.toHaveBeenCalled();
    await new Promise((listo) => setTimeout(listo, ESPERA_ANTES_DE_CONFIRMAR_MS + 100));
    await userEvent.dblClick(confirmar());
    expect(alAgregar).toHaveBeenCalledTimes(1);
    expect(alAgregar.mock.calls[0]?.[0]).toMatchObject({ productoId: "p-1", confirmaCero: true });
  });

  it("«Cancelar» no agrega nada", async () => {
    const alAgregar = await catalogo("0.00");
    await userEvent.click(page.getByRole("button", { name: "Cancelar", exact: true }));
    expect(alAgregar).not.toHaveBeenCalled();
  });

  it("un plato con precio se agrega directo, sin aviso ni confirmación", async () => {
    const alAgregar = await catalogo("800.00");
    expect(alAgregar).toHaveBeenCalledTimes(1);
    expect(alAgregar.mock.calls[0]?.[0]).not.toHaveProperty("confirmaCero");
    expect(confirmar().elements()).toHaveLength(0);
  });
});
