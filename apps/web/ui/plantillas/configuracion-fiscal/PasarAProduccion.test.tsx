import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  errorDeCodigo,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { PERMITIDO, enArmazon, legibleYTocable, ventana } from "./ayudas-de-pruebas";
import { PasarAProduccion } from "./PasarAProduccion.cliente";

/**
 * «Pasar a producción» con su ventana de confirmación (D-48) en Chromium: accesible, con el foco atrapado, que se cierra con Escape y devuelve el
 * foco al botón que la abrió. El pedido lleva la versión que vio la pantalla y es uno solo aunque se toque tres veces. La acción del servidor va
 * simulada. La ventana vivía en el detalle del punto de venta; ahora la usa «Activar facturación» (DEC-FIS-049).
 */
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

type Accion = (pedido: unknown) => Promise<Respuesta<unknown>>;
const cambiarAmbiente = vi.fn<Accion>();
const alTerminarBien = vi.fn<() => void>();

const BIEN: Respuesta<unknown> = { ok: true, dato: { yaEstaba: false } };
const PUNTO = { id: "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b", version: 7 };

const pantalla = () => (
  <PasarAProduccion
    punto={PUNTO}
    cambiarAmbiente={cambiarAmbiente}
    oferta={PERMITIDO}
    alTerminarBien={alTerminarBien}
  />
);

beforeEach(() => {
  for (const f of [cambiarAmbiente, alTerminarBien, router.push, router.refresh]) f.mockReset();
});
afterEach(async () => {
  await page.viewport(390, 844);
});

const pasarAProduccion = () => page.getByRole("button", { name: "Pasar a producción" }).first();
const dialogo = () => page.getByRole("dialog", { name: "¿Pasar a producción?" });
const enLaVentana = (nombre: string) => dialogo().getByRole("button", { name: nombre });
function puerta() {
  let soltar: (r: Respuesta<unknown>) => void = () => undefined;
  const espera = new Promise<Respuesta<unknown>>((resolve) => {
    soltar = resolve;
  });
  return { espera, soltar };
}

describe("pasar a producción y su ventana de confirmación (D-48)", () => {
  it("«Pasar a producción» abre la ventana con el aviso aprobado; no envía nada todavía", async () => {
    await render(pantalla());
    tocar(pasarAProduccion());
    await expect.element(dialogo()).toBeVisible();
    await expect
      .element(
        dialogo().getByText(
          "Un punto de venta que pasó a producción no vuelve al ambiente de pruebas.",
        ),
      )
      .toBeVisible();
    expect(cambiarAmbiente).not.toHaveBeenCalled();
    // El cuerpo describe a la ventana para el lector de pantalla.
    const descripcion = dialogo().element().getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(descripcion)?.textContent).toContain(
      "no vuelve al ambiente de pruebas",
    );
  });

  it.each([390, 1280])(
    "a %i px la ventana abierta no tiene violaciones de accesibilidad y se lee y se toca bien",
    async (ancho) => {
      await ventana(ancho);
      await render(enArmazon("Punto de venta 00002", pantalla()));
      tocar(pasarAProduccion());
      await expect.element(dialogo()).toBeVisible();
      expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
      legibleYTocable();
    },
  );

  it("el foco entra a la ventana (en el título, no en el botón que cambia el ambiente) y no sale con Tab", async () => {
    await render(pantalla());
    tocar(pasarAProduccion());
    await expect.element(dialogo()).toBeVisible();
    const titulo = dialogo().getByRole("heading", { name: "¿Pasar a producción?" }).element();
    await vi.waitFor(() => expect(document.activeElement).toBe(titulo));
    const dentro = (): boolean => dialogo().element().contains(document.activeElement);
    for (let i = 0; i < 8; i += 1) {
      await userEvent.tab();
      expect(dentro()).toBe(true);
    }
    for (let i = 0; i < 8; i += 1) {
      await userEvent.tab({ shift: true });
      expect(dentro()).toBe(true);
    }
  });

  it("Escape la cierra sin enviar y devuelve el foco al botón que la abrió", async () => {
    await render(pantalla());
    const boton = pasarAProduccion();
    tocar(boton);
    await expect.element(dialogo()).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(dialogo()).not.toBeInTheDocument();
    await vi.waitFor(() => expect(document.activeElement).toBe(boton.element()));
    expect(cambiarAmbiente).not.toHaveBeenCalled();
  });

  it("«Cancelar» la cierra sin enviar y devuelve el foco", async () => {
    await render(pantalla());
    const boton = pasarAProduccion();
    tocar(boton);
    await expect.element(dialogo()).toBeVisible();
    tocar(enLaVentana("Cancelar"));
    await expect.element(dialogo()).not.toBeInTheDocument();
    await vi.waitFor(() => expect(document.activeElement).toBe(boton.element()));
    expect(cambiarAmbiente).not.toHaveBeenCalled();
  });

  it("confirmar manda el id, el ambiente y la versión que vio la pantalla UNA vez aunque se toque tres veces, cierra la ventana y recarga", async () => {
    const abierta = puerta();
    cambiarAmbiente.mockReturnValue(abierta.espera);
    await render(pantalla());
    const boton = pasarAProduccion();
    tocar(boton);
    await expect.element(dialogo()).toBeVisible();
    const confirmar = enLaVentana("Pasar a producción");
    tocar(confirmar);
    tocar(confirmar);
    tocar(confirmar);
    abierta.soltar(BIEN);
    await expect.element(dialogo()).not.toBeInTheDocument();
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(cambiarAmbiente).toHaveBeenCalledTimes(1);
    expect(cambiarAmbiente).toHaveBeenCalledWith({
      puntoDeVentaId: PUNTO.id,
      ambiente: "PRODUCCION",
      versionEsperada: 7,
    });
    // Quien lo usa decide adónde va el foco al terminar bien (el botón desaparece al refrescar: de producción no se vuelve).
    await vi.waitFor(() => expect(alTerminarBien).toHaveBeenCalledTimes(1));
  });

  it("mientras cambia el ambiente, el botón de la ventana dice «Guardando…»", async () => {
    const abierta = puerta();
    cambiarAmbiente.mockReturnValue(abierta.espera);
    await render(pantalla());
    tocar(pasarAProduccion());
    await expect.element(dialogo()).toBeVisible();
    tocar(enLaVentana("Pasar a producción"));
    await expect.element(enLaVentana("Guardando…")).toBeVisible();
    abierta.soltar(BIEN);
    await expect.element(dialogo()).not.toBeInTheDocument();
  });

  it("mientras envía la ventana no se cierra con Escape", async () => {
    const abierta = puerta();
    cambiarAmbiente.mockReturnValue(abierta.espera);
    await render(pantalla());
    tocar(pasarAProduccion());
    await expect.element(dialogo()).toBeVisible();
    tocar(enLaVentana("Pasar a producción"));
    await vi.waitFor(() => expect(cambiarAmbiente).toHaveBeenCalledTimes(1));
    await userEvent.keyboard("{Escape}");
    await expect.element(dialogo()).toBeVisible();
    abierta.soltar(BIEN);
    await expect.element(dialogo()).not.toBeInTheDocument();
  });

  it("si el servidor lo rechaza, la ventana sigue abierta y dice por qué con el texto del catálogo", async () => {
    cambiarAmbiente.mockResolvedValue({ ok: false, error: errorDeCodigo("FISCAL_SERIE_EN_CURSO") });
    await render(pantalla());
    tocar(pasarAProduccion());
    await expect.element(dialogo()).toBeVisible();
    tocar(enLaVentana("Pasar a producción"));
    await expect
      .element(
        dialogo().getByText("Hay un comprobante en proceso en este punto de venta.", {
          exact: false,
        }),
      )
      .toBeVisible();
    expect(document.body.textContent).not.toContain("FISCAL_SERIE_EN_CURSO");
    expect(router.refresh).not.toHaveBeenCalled();
    // Un rechazo deja el botón disponible: la regla es del servidor.
    await expect.element(enLaVentana("Pasar a producción")).toBeEnabled();
    // Cancelar y volver a abrirla: el error anterior ya no está.
    tocar(enLaVentana("Cancelar"));
    await expect.element(dialogo()).not.toBeInTheDocument();
    tocar(pasarAProduccion());
    await expect.element(dialogo()).toBeVisible();
    expect(dialogo().element().textContent).not.toContain("en proceso");
  });

  it("ARCA no tiene el punto de venta: la ventana dice por qué con el texto del catálogo y el botón sigue disponible (el servidor decide)", async () => {
    cambiarAmbiente.mockResolvedValue({
      ok: false,
      error: errorDeCodigo("FISCAL_PUNTO_DE_VENTA_NO_HABILITADO_EN_ARCA"),
    });
    await render(pantalla());
    tocar(pasarAProduccion());
    await expect.element(dialogo()).toBeVisible();
    tocar(enLaVentana("Pasar a producción"));
    await expect
      .element(
        dialogo().getByText("ARCA no tiene este punto de venta para facturar por web services", {
          exact: false,
        }),
      )
      .toBeVisible();
    await expect.element(enLaVentana("Pasar a producción")).toBeEnabled();
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
  });

  it("versión desactualizada: avisa y recarga lo último", async () => {
    cambiarAmbiente.mockResolvedValue({
      ok: false,
      error: errorDeCodigo("FISCAL_VERSION_DESACTUALIZADA"),
    });
    await render(pantalla());
    tocar(pasarAProduccion());
    await expect.element(dialogo()).toBeVisible();
    tocar(enLaVentana("Pasar a producción"));
    await expect
      .element(dialogo().getByText("Los datos cambiaron mientras los mirabas.", { exact: false }))
      .toBeVisible();
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it("la red se corta: reintenta el MISMO pedido (misma versión) y la ventana no se puede cerrar mientras verifica", async () => {
    const segunda = puerta();
    cambiarAmbiente
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockReturnValueOnce(segunda.espera);
    await render(pantalla());
    tocar(pasarAProduccion());
    await expect.element(dialogo()).toBeVisible();
    tocar(enLaVentana("Pasar a producción"));
    await vi.waitFor(() => expect(cambiarAmbiente).toHaveBeenCalledTimes(2), { timeout: 5000 });
    await userEvent.keyboard("{Escape}");
    await expect.element(dialogo()).toBeVisible();
    segunda.soltar(BIEN);
    await expect.element(dialogo()).not.toBeInTheDocument();
    expect(cambiarAmbiente.mock.calls[1]).toEqual(cambiarAmbiente.mock.calls[0]);
  });

  it("apagado por el servidor (módulo o permiso) o por quien lo usa: sale deshabilitado, con su motivo, y tocarlo no abre la ventana", async () => {
    await render(
      <PasarAProduccion
        punto={PUNTO}
        cambiarAmbiente={cambiarAmbiente}
        oferta={{ permitida: false, motivo: "Sin permiso." }}
      />,
    );
    await expect.element(pasarAProduccion()).toBeDisabled();
    await expect.element(page.getByText("Sin permiso.")).toBeVisible();
    tocar(pasarAProduccion());
    expect(page.getByRole("dialog").elements()).toHaveLength(0);
    expect(cambiarAmbiente).not.toHaveBeenCalled();
  });

  it("`apagado` lo deshabilita aunque el servidor lo deje (los pasos de «Activar facturación» no están listos)", async () => {
    await render(
      <PasarAProduccion
        punto={PUNTO}
        cambiarAmbiente={cambiarAmbiente}
        oferta={PERMITIDO}
        apagado
      />,
    );
    await expect.element(pasarAProduccion()).toBeDisabled();
  });
});
