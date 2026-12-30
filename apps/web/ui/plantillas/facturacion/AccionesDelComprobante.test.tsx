import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { restaurarConexion, tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import {
  AccionesDelComprobante,
  type AccionDeGestion,
  type OfertaDeGestion,
} from "./AccionesDelComprobante.cliente";
import { gestionDelComprobante } from "./gestion-del-comprobante";

/** Resincronizar, reintentar y descartar desde el detalle: qué se ofrece en cada estado, un solo envío con varios toques, descartar se confirma y el rechazo queda a la vista. */

const router = { refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

afterEach(() => restaurarConexion());

const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });

/** Una acción que no contesta hasta que la prueba la libera: así varios toques caen mientras envía. */
function lenta(respuesta: Awaited<ReturnType<AccionDeGestion>> = { ok: true }) {
  let soltar: () => void = () => undefined;
  const espera = new Promise<void>((r) => (soltar = r));
  const accion = vi.fn(async () => {
    await espera;
    return respuesta;
  });
  return { accion, soltar: () => soltar() };
}
const oferta = (accion: AccionDeGestion): OfertaDeGestion => ({
  permitida: true,
  motivo: null,
  accion,
});

describe("qué se ofrece", () => {
  it("con la serie bloqueada, resincronizar y descartar; sin bloqueo, reintentar y descartar; lo resuelto, nada", () => {
    expect(gestionDelComprobante({ estado: "CONFLICTO", serieBloqueada: true })).toEqual({
      resincronizar: true,
      reintentar: false,
      descartar: true,
    });
    expect(gestionDelComprobante({ estado: "PENDIENTE", serieBloqueada: false })).toEqual({
      resincronizar: false,
      reintentar: true,
      descartar: true,
    });
    for (const estado of [
      "AUTORIZADO",
      "EN_VALIDACION",
      "INCIERTO",
      "RECHAZADO",
      "DESCARTADO",
    ] as const) {
      expect(gestionDelComprobante({ estado, serieBloqueada: true })).toEqual({
        resincronizar: false,
        reintentar: false,
        descartar: false,
      });
    }
  });
});

describe("AccionesDelComprobante", () => {
  it("un triple toque en «Reintentar» es un solo envío y mientras envía las demás no se tocan", async () => {
    const r = lenta();
    const d = lenta();
    await render(
      <AccionesDelComprobante
        resincronizar={null}
        reintentar={oferta(r.accion)}
        descartar={oferta(d.accion)}
      />,
    );
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    tocar(boton("Reintentar"));
    tocar(boton("Reintentar"));
    tocar(boton("Reintentar"));
    await expect.element(boton("Descartar")).toBeDisabled();
    r.soltar();
    await expect.element(boton("Descartar")).toBeEnabled();
    expect(r.accion).toHaveBeenCalledTimes(1);
    expect(d.accion).not.toHaveBeenCalled();
  });

  it("«Descartar» se confirma: cancelar no envía y confirmar envía una vez", async () => {
    const d = lenta();
    await render(
      <AccionesDelComprobante
        resincronizar={null}
        reintentar={null}
        descartar={oferta(d.accion)}
      />,
    );
    await userEvent.click(boton("Descartar"));
    await userEvent.click(boton("Cancelar"));
    expect(d.accion).not.toHaveBeenCalled();
    await userEvent.click(boton("Descartar"));
    const confirmar = page.getByRole("dialog").getByRole("button", { name: "Descartar" });
    tocar(confirmar);
    tocar(confirmar);
    d.soltar();
    await vi.waitFor(() => expect(page.getByRole("dialog").query()).toBeNull());
    expect(d.accion).toHaveBeenCalledTimes(1);
  });

  it("el rechazo del servidor queda a la vista y sin permiso el botón dice a quién pedírselo", async () => {
    const r = lenta({ ok: false, error: errorDeCodigo("FISCAL_SERIE_NO_BLOQUEADA") });
    r.soltar();
    await render(
      <AccionesDelComprobante
        resincronizar={oferta(r.accion)}
        reintentar={{
          permitida: false,
          motivo: "Pedíselo a alguien con el permiso.",
          accion: r.accion,
        }}
        descartar={null}
      />,
    );
    await expect.element(boton("Reintentar")).toBeDisabled();
    await expect.element(page.getByText("Pedíselo a alguien con el permiso.")).toBeVisible();
    await userEvent.click(boton("Resincronizar"));
    await expect.element(page.getByText(/no hace falta resincronizar/)).toBeVisible();
  });

  it("con la red cortada avisa que no se puede enviar y NO vuelve a leer la pantalla", async () => {
    router.refresh.mockReset();
    const cortada = vi.fn<AccionDeGestion>(() => Promise.reject(new TypeError("Failed to fetch")));
    await render(
      <AccionesDelComprobante resincronizar={null} reintentar={oferta(cortada)} descartar={null} />,
    );
    await userEvent.click(boton("Reintentar"));
    await expect.element(page.getByText("No se puede enviar sin conexión.")).toBeVisible();
    expect(router.refresh).not.toHaveBeenCalled();
    await expect.element(boton("Reintentar")).toBeEnabled();
  });

  it("si el intento sigue en proceso, se vuelve a leer una vez más, sola", async () => {
    router.refresh.mockReset();
    const sigue = vi.fn<AccionDeGestion>(() => Promise.resolve({ ok: true, enProceso: true }));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await render(
        <AccionesDelComprobante resincronizar={null} reintentar={oferta(sigue)} descartar={null} />,
      );
      tocar(boton("Reintentar"));
      await vi.waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
      await vi.advanceTimersByTimeAsync(25_000);
      expect(router.refresh).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(router.refresh).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("si para entonces no hay conexión, no se vuelve a leer sola", async () => {
    router.refresh.mockReset();
    const sigue = vi.fn<AccionDeGestion>(() => Promise.resolve({ ok: true, enProceso: true }));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const enLinea = vi.spyOn(navigator, "onLine", "get");
    try {
      await render(
        <AccionesDelComprobante resincronizar={null} reintentar={oferta(sigue)} descartar={null} />,
      );
      tocar(boton("Reintentar"));
      await vi.waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
      enLinea.mockReturnValue(false);
      await vi.advanceTimersByTimeAsync(25_000);
      expect(router.refresh).toHaveBeenCalledTimes(1);
    } finally {
      enLinea.mockRestore();
      vi.useRealTimers();
    }
  });
});
