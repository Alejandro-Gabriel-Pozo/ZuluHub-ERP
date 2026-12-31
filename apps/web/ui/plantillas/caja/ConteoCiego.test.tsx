import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import {
  errorDeCodigo,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { BIEN, CONTEO } from "./ayudas-de-pruebas";
import { FormularioDeCierre } from "./FormularioDeCierre.cliente";
import type { ConteoDeLaCaja } from "./modelo-de-conteo-de-caja";

/**
 * Conteo ciego en Chromium (DEC-AUD-015, DEC-AUD-017): sin lo esperado hasta «Confirmar conteo», sin «Conforme», con lo que falta nombrado, y lo escrito conservado cuando los datos cambiaron.
 */
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const cerrar = vi.fn<(pedido: unknown) => Promise<Respuesta<unknown>>>();
const confirmarConteo = vi.fn<(pedido: unknown) => Promise<Respuesta<unknown>>>();

/** Lo que manda el servidor antes de confirmar: ninguna línea trae lo esperado. */
const CIEGO = {
  ...CONTEO,
  conteoCiego: true,
  declaraciones: 0,
  lineas: CONTEO.lineas.map((l) => ({ ...l, esperado: null })),
};
const CONFIRMADO: Respuesta<unknown> = {
  ok: true,
  dato: {
    declaraciones: 1,
    arqueo: CONTEO.lineas.map((l) => ({
      medioDePagoId: l.medioDePagoId,
      cuentaDeCobroId: l.cuentaDeCobroId,
      esperado: l.esperado,
    })),
  },
};

beforeEach(() => {
  cerrar.mockReset().mockResolvedValue(BIEN);
  confirmarConteo.mockReset().mockResolvedValue(CONFIRMADO);
  router.refresh.mockReset();
});

const formulario = (
  cancelar: () => Promise<Respuesta<unknown>> = () => Promise.resolve(BIEN),
  conteo: ConteoDeLaCaja = CIEGO,
) => (
  <FormularioDeCierre
    conteo={conteo}
    cerrar={cerrar}
    cancelarCierre={cancelar}
    anotarConteo={() => Promise.resolve(BIEN)}
    confirmarConteo={confirmarConteo}
    puedeCerrar
    puedeCancelarCierre
    largoMaximoDeLaObservacion={30}
    alCerrar={() => undefined}
    alCancelarElCierre={() => undefined}
    alVolver={() => undefined}
  />
);
const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });

async function contarTodo() {
  await userEvent.fill(page.getByLabelText("$ 20.000", { exact: true }), "2");
  for (const contado of page.getByLabelText("Contado").elements()) {
    await userEvent.fill(contado, "0");
  }
}

describe("Contar a ciegas", () => {
  it("antes de confirmar no hay esperado, diferencia ni «Conforme», y falta contar lo que no se escribió (un cero vale)", async () => {
    await render(formulario());
    expect(page.getByText("Esperado").elements()).toHaveLength(0);
    expect(page.getByText("Diferencia").elements()).toHaveLength(0);
    expect(page.getByRole("button", { name: /Conforme/ }).elements()).toHaveLength(0);
    await expect.element(boton("Confirmar conteo")).toBeDisabled();
    await expect.element(page.getByText(/^Falta contar: Efectivo, /)).toBeVisible();
    await contarTodo();
    await expect.element(boton("Confirmar conteo")).toBeEnabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("al confirmar manda lo contado y recién ahí muestra lo esperado; lo escrito queda fijo hasta «Volver a contar»; un doble toque no cierra", async () => {
    await render(formulario());
    await contarTodo();
    tocar(boton("Confirmar conteo"));
    await expect.element(boton("Cerrar caja")).toBeVisible();
    tocar(boton("Cerrar caja"));
    expect(cerrar).not.toHaveBeenCalled();
    expect(confirmarConteo).toHaveBeenCalledTimes(1);
    expect(confirmarConteo.mock.calls[0]?.[0]).toMatchObject({ declaracionesVistas: 0 });
    await expect.element(page.getByText("Esperado").first()).toBeVisible();
    await expect.element(page.getByLabelText("Monedas")).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await new Promise((listo) => setTimeout(listo, 600));
    tocar(boton("Volver a contar"));
    await expect.element(page.getByLabelText("Monedas")).toBeEnabled();
    await expect.element(page.getByLabelText("$ 20.000", { exact: true })).toHaveValue("2");
    expect(page.getByText("Esperado").elements()).toHaveLength(0);
    tocar(boton("Confirmar conteo"));
    await expect.element(boton("Cerrar caja")).toBeVisible();
    expect(confirmarConteo.mock.calls[1]?.[0]).toMatchObject({ declaracionesVistas: 1 });
  });

  it("confirmado y leído, «Cerrar caja» manda lo mismo que se confirmó, sin «conforme»", async () => {
    await render(formulario());
    await contarTodo();
    tocar(boton("Confirmar conteo"));
    await expect.element(boton("Cerrar caja")).toBeVisible();
    await new Promise((listo) => setTimeout(listo, 600));
    tocar(boton("Cerrar caja"));
    expect(cerrar).toHaveBeenCalledTimes(1);
    expect(cerrar.mock.calls[0]?.[0]).toMatchObject({ conformeGeneral: false });
  });

  it("si los datos cambiaron lo dice, vuelve a leer y conserva lo escrito", async () => {
    confirmarConteo.mockResolvedValue({ ok: false, error: errorDeCodigo("CAJA_CONTEO_CAMBIO") });
    await render(formulario());
    await contarTodo();
    tocar(boton("Confirmar conteo"));
    await expect.element(page.getByText(/^Los datos cambiaron/)).toBeVisible();
    await expect.element(page.getByLabelText("$ 20.000", { exact: true })).toHaveValue("2");
    await expect.element(boton("Confirmar conteo")).toBeEnabled();
    expect(router.refresh).toHaveBeenCalled();
  });

  // Hallazgo de Diseño: al aparecer lo esperado los botones se corren; el segundo toque de un doble toque no puede caer en «Cancelar cierre» ni en «Volver».
  it("si lo encienden con el conteo a medio escribir, no pierde lo escrito y pide confirmar; si lo apagan, avisa y sigue como siempre", async () => {
    const abierto = { ...CONTEO, conteoCiego: false };
    const { rerender } = await render(formulario(undefined, abierto));
    await userEvent.fill(page.getByLabelText("$ 20.000", { exact: true }), "2");
    await rerender(formulario(undefined, CIEGO));
    await expect.element(page.getByLabelText("$ 20.000", { exact: true })).toHaveValue("2");
    expect(page.getByText("Esperado").elements()).toHaveLength(0);
    await expect.element(boton("Confirmar conteo")).toBeVisible();

    confirmarConteo.mockResolvedValue({ ok: false, error: errorDeCodigo("CAJA_CONTEO_CAMBIO") });
    for (const contado of page.getByLabelText("Contado").elements()) {
      await userEvent.fill(contado, "0");
    }
    tocar(boton("Confirmar conteo"));
    await expect.element(page.getByText(/^Los datos cambiaron/)).toBeVisible();
    await rerender(formulario(undefined, abierto));
    await expect.element(page.getByText(/^Los datos cambiaron/)).toBeVisible();
    await expect.element(page.getByLabelText("$ 20.000", { exact: true })).toHaveValue("2");
    await expect.element(boton("Cerrar caja")).toBeVisible();
  });

  // Hallazgo de Diseño: lo encienden, «Cerrar caja» pide confirmar y, ya confirmado, ese aviso no puede quedar (manda a un botón que no está).
  it("el pedido de confirmar se va al confirmar el conteo", async () => {
    cerrar.mockResolvedValueOnce({
      ok: false,
      error: errorDeCodigo("CAJA_FALTA_CONFIRMAR_EL_CONTEO"),
    });
    const abierto = { ...CONTEO, conteoCiego: false };
    const { rerender } = await render(formulario(undefined, abierto));
    await userEvent.fill(page.getByLabelText("$ 20.000", { exact: true }), "2");
    for (const contado of page.getByLabelText("Contado").elements()) {
      await userEvent.fill(contado, "0");
    }
    tocar(boton("Cerrar caja"));
    await expect.element(page.getByText(/Tocá «Confirmar conteo»/)).toBeVisible();
    await rerender(formulario(undefined, CIEGO));
    tocar(boton("Confirmar conteo"));
    await expect.element(boton("Volver a contar")).toBeVisible();
    expect(page.getByText(/Tocá «Confirmar conteo»/).elements()).toHaveLength(0);
  });

  it.each([360, 390])(
    "en el celular (%i px), donde estaba «Confirmar conteo» no queda ningún botón que cancele ni cierre",
    async (ancho) => {
      await page.viewport(ancho, 844);
      await render(<div style={{ padding: "0 16px" }}>{formulario()}</div>);
      await contarTodo();
      const confirmar = boton("Confirmar conteo").element() as HTMLElement;
      confirmar.scrollIntoView({ block: "end" });
      const antes = confirmar.getBoundingClientRect();
      const x = antes.x + antes.width / 2;
      const y = antes.y + antes.height / 2;
      tocar(boton("Confirmar conteo"));
      await expect.element(boton("Volver a contar")).toBeVisible();
      await new Promise((listo) => setTimeout(listo, 100));
      const debajoDelDedo = document.elementFromPoint(x, y)?.closest("button");
      expect(debajoDelDedo?.textContent ?? null).toBeNull();
    },
  );

  it("apenas confirmado, «Cancelar cierre» y «Volver» no toman el toque", async () => {
    const cancelar = vi.fn(() => Promise.resolve(BIEN));
    await render(formulario(cancelar));
    await contarTodo();
    tocar(boton("Confirmar conteo"));
    await expect.element(boton("Volver a contar")).toBeVisible();
    tocar(boton("Cancelar cierre"));
    tocar(boton("Volver"));
    expect(cancelar).not.toHaveBeenCalled();
  });

  it.each([360, 390])("en el celular (%i px) con letra de 28px no se ensancha", async (ancho) => {
    await page.viewport(ancho, 1600);
    document.documentElement.style.fontSize = "28px";
    try {
      await render(<div style={{ padding: "0 16px" }}>{formulario()}</div>);
      const sinDesborde = () => {
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
      };
      sinDesborde();
      await contarTodo();
      tocar(boton("Confirmar conteo"));
      await expect.element(boton("Volver a contar")).toBeVisible();
      sinDesborde();
    } finally {
      document.documentElement.style.fontSize = "";
    }
  });
});
