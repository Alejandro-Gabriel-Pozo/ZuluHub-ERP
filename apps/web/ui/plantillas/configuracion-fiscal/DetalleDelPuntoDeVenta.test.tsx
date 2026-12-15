import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  errorDeCodigo,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import {
  DOMICILIO_DE_PRUEBA,
  TODO_PERMITIDO,
  enArmazon,
  legibleYTocable,
  ventana,
} from "./ayudas-de-pruebas";
import { DetalleDelPuntoDeVenta } from "./DetalleDelPuntoDeVenta.cliente";
import { armarElPuntoDeVenta, type PuntoParaConfigurar } from "./modelo-de-puntos-de-venta";

/**
 * La pantalla de un punto de venta en Chromium: activar y desactivar (idempotentes) y el paso a «Activar facturación» (DEC-FIS-049); la ventana de
 * confirmación del cambio de ambiente (D-48) se prueba en `PasarAProduccion.test.tsx`. Las acciones del servidor van simuladas.
 */
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

type Accion = (pedido: unknown) => Promise<Respuesta<unknown>>;
const activar = vi.fn<Accion>();
const desactivar = vi.fn<Accion>();

const BIEN: Respuesta<unknown> = { ok: true, dato: { yaEstaba: false } };
const INESPERADO: Respuesta<unknown> = {
  ok: false,
  error: { ...errorDeCodigo("ERROR_INTERNO"), referencia: "PD-ABCD-0123" },
};

const PUNTO: PuntoParaConfigurar = {
  id: "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b",
  numero: 2,
  activo: true,
  ambiente: "HOMOLOGACION",
  sucursal: { id: "s-norte", nombre: "Sucursal Norte", activa: true },
  tieneDomicilio: true,
  domicilio: DOMICILIO_DE_PRUEBA,
  hayNumerosUsados: false,
  version: 7,
};

const pantalla = (cambios: Partial<PuntoParaConfigurar> = {}) => {
  const punto = { ...PUNTO, ...cambios };
  return (
    <DetalleDelPuntoDeVenta
      armado={armarElPuntoDeVenta(punto)}
      punto={{ id: punto.id, activo: punto.activo, version: punto.version }}
      activar={activar}
      desactivar={desactivar}
      rutaDeEdicion={`/configuracion-fiscal/puntos-de-venta/${punto.id}?editar=1`}
      rutaDeActivacion={`/configuracion-fiscal/puntos-de-venta/${punto.id}/activar`}
      acciones={TODO_PERMITIDO}
    />
  );
};

beforeEach(() => {
  for (const f of [activar, desactivar, router.push, router.refresh]) f.mockReset();
});
afterEach(async () => {
  await page.viewport(390, 844);
});

const pasarAProduccion = () => page.getByRole("button", { name: "Pasar a producción" }).first();
function puerta() {
  let soltar: (r: Respuesta<unknown>) => void = () => undefined;
  const espera = new Promise<Respuesta<unknown>>((resolve) => {
    soltar = resolve;
  });
  return { espera, soltar };
}

describe("un punto de venta: accesibilidad y medidas", () => {
  it.each([390, 1280])(
    "a %i px: sin violaciones como página, legible y tocable, sin desborde lateral",
    async (ancho) => {
      await ventana(ancho);
      await render(enArmazon("Punto de venta 00002", pantalla()));
      expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
      legibleYTocable();
      await expect.element(page.getByText("Sucursal Norte")).toBeVisible();
      await expect.element(page.getByText("Activo", { exact: true })).toBeVisible();
      await expect.element(page.getByText("Pruebas", { exact: true })).toBeVisible();
    },
  );

  it("«Estado» y «Ambiente» tienen su rótulo visible; el aviso de pruebas aparece solo en ambiente de pruebas", async () => {
    const enPruebas = await render(pantalla());
    await expect.element(page.getByText("Estado", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Ambiente", { exact: true })).toBeVisible();
    await expect
      .element(page.getByText("Las facturas de pruebas no tienen valor fiscal."))
      .toBeVisible();
    await enPruebas.unmount();
    await render(pantalla({ ambiente: "PRODUCCION" }));
    expect(document.body.textContent).not.toContain("valor fiscal");
    await expect.element(page.getByText("Producción", { exact: true })).toBeVisible();
  });

  it("en producción ya no se ofrece pasar a producción", async () => {
    await render(pantalla({ ambiente: "PRODUCCION" }));
    await expect.element(page.getByText("Producción", { exact: true })).toBeVisible();
    expect(document.body.textContent).not.toContain("Pasar a producción");
  });

  it("«Pasar a producción» lleva a «Activar facturación» del mismo punto de venta, sin abrir ventana ni enviar nada (DEC-FIS-049)", async () => {
    await render(pantalla());
    tocar(pasarAProduccion());
    expect(router.push).toHaveBeenCalledWith(
      `/configuracion-fiscal/puntos-de-venta/${PUNTO.id}/activar`,
    );
    expect(document.querySelector("[role=dialog]")).toBeNull();
  });

  it("«Editar» lleva a la edición del mismo punto de venta", async () => {
    await render(pantalla());
    tocar(page.getByRole("button", { name: "Editar" }));
    expect(router.push).toHaveBeenCalledWith(
      `/configuracion-fiscal/puntos-de-venta/${PUNTO.id}?editar=1`,
    );
  });
});

describe("activar y desactivar", () => {
  it("«Desactivar» manda solo el id; el doble toque es un solo envío; al terminar recarga la pantalla", async () => {
    const abierta = puerta();
    desactivar.mockReturnValue(abierta.espera);
    await render(pantalla());
    const boton = page.getByRole("button", { name: "Desactivar" });
    tocar(boton);
    tocar(boton);
    tocar(boton);
    abierta.soltar(BIEN);
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(desactivar).toHaveBeenCalledTimes(1);
    expect(desactivar).toHaveBeenCalledWith({ puntoDeVentaId: PUNTO.id });
    expect(activar).not.toHaveBeenCalled();
  });

  it("mientras envía, el botón dice «Guardando…»", async () => {
    const abierta = puerta();
    desactivar.mockReturnValue(abierta.espera);
    await render(pantalla());
    tocar(page.getByRole("button", { name: "Desactivar" }));
    await expect.element(page.getByRole("button", { name: "Guardando…" })).toBeVisible();
    abierta.soltar(BIEN);
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it("«Activar» (en uno no activo) manda solo el id a su acción", async () => {
    activar.mockResolvedValue(BIEN);
    await render(pantalla({ activo: false }));
    await expect.element(page.getByText("No activo", { exact: true })).toBeVisible();
    tocar(page.getByRole("button", { name: "Activar" }));
    await vi.waitFor(() => expect(activar).toHaveBeenCalledTimes(1));
    expect(activar).toHaveBeenCalledWith({ puntoDeVentaId: PUNTO.id });
    expect(desactivar).not.toHaveBeenCalled();
  });

  it("sin domicilio: «Para activarlo, cargá un domicilio.» y no recarga", async () => {
    activar.mockResolvedValue({
      ok: false,
      error: { ...errorDeCodigo("FISCAL_PUNTO_DE_VENTA_SIN_DOMICILIO"), campo: "domicilio" },
    });
    await render(pantalla({ activo: false, tieneDomicilio: false, domicilio: null }));
    tocar(page.getByRole("button", { name: "Activar" }));
    await expect.element(page.getByText("Para activarlo, cargá un domicilio.")).toBeVisible();
    expect(document.body.textContent).not.toContain("FISCAL_PUNTO_DE_VENTA_SIN_DOMICILIO");
    expect(router.refresh).not.toHaveBeenCalled();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("la red se corta: reintenta el MISMO pedido y el botón queda bloqueado mientras verifica", async () => {
    const segunda = puerta();
    desactivar
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockReturnValueOnce(segunda.espera);
    await render(pantalla());
    tocar(page.getByRole("button", { name: "Desactivar" }));
    await vi.waitFor(() => expect(desactivar).toHaveBeenCalledTimes(2), { timeout: 5000 });
    await expect
      .element(page.getByRole("status").first())
      .toHaveTextContent("Verificando si se registró…");
    // Mientras verifica, el botón dice «Guardando…» y no se puede tocar.
    await expect.element(page.getByRole("button", { name: "Guardando…" })).toBeDisabled();
    segunda.soltar(BIEN);
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(desactivar.mock.calls[1]).toEqual(desactivar.mock.calls[0]);
  });

  it("un INESPERADO devuelto como valor queda incierto, con la referencia, y reintenta lo mismo", async () => {
    const segunda = puerta();
    desactivar.mockResolvedValueOnce(INESPERADO).mockReturnValueOnce(segunda.espera);
    await render(pantalla());
    tocar(page.getByRole("button", { name: "Desactivar" }));
    await vi.waitFor(() => expect(desactivar).toHaveBeenCalledTimes(2), { timeout: 5000 });
    await expect.element(page.getByText("PD-ABCD-0123", { exact: false })).toBeVisible();
    segunda.soltar(BIEN);
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(desactivar.mock.calls[1]).toEqual(desactivar.mock.calls[0]);
  });
});
