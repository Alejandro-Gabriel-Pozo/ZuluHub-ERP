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

const formulario = () => (
  <FormularioDeCierre
    conteo={CIEGO}
    cerrar={cerrar}
    cancelarCierre={() => Promise.resolve(BIEN)}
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
    await tocar(boton("Confirmar conteo"));
    await expect.element(boton("Cerrar caja")).toBeVisible();
    await tocar(boton("Cerrar caja"));
    expect(cerrar).not.toHaveBeenCalled();
    expect(confirmarConteo).toHaveBeenCalledTimes(1);
    expect(confirmarConteo.mock.calls[0]?.[0]).toMatchObject({ declaracionesVistas: 0 });
    await expect.element(page.getByText("Esperado").first()).toBeVisible();
    await expect.element(page.getByLabelText("Monedas")).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await new Promise((listo) => setTimeout(listo, 600));
    await tocar(boton("Volver a contar"));
    await expect.element(page.getByLabelText("Monedas")).toBeEnabled();
    await expect.element(page.getByLabelText("$ 20.000", { exact: true })).toHaveValue("2");
    expect(page.getByText("Esperado").elements()).toHaveLength(0);
    await tocar(boton("Confirmar conteo"));
    await expect.element(boton("Cerrar caja")).toBeVisible();
    expect(confirmarConteo.mock.calls[1]?.[0]).toMatchObject({ declaracionesVistas: 1 });
  });

  it("confirmado y leído, «Cerrar caja» manda lo mismo que se confirmó, sin «conforme»", async () => {
    await render(formulario());
    await contarTodo();
    await tocar(boton("Confirmar conteo"));
    await expect.element(boton("Cerrar caja")).toBeVisible();
    await new Promise((listo) => setTimeout(listo, 600));
    await tocar(boton("Cerrar caja"));
    expect(cerrar).toHaveBeenCalledTimes(1);
    expect(cerrar.mock.calls[0]?.[0]).toMatchObject({ conformeGeneral: false });
  });

  it("si los datos cambiaron lo dice, vuelve a leer y conserva lo escrito", async () => {
    confirmarConteo.mockResolvedValue({ ok: false, error: errorDeCodigo("CAJA_CONTEO_CAMBIO") });
    await render(formulario());
    await contarTodo();
    await tocar(boton("Confirmar conteo"));
    await expect.element(page.getByText(/^Los datos cambiaron/)).toBeVisible();
    await expect.element(page.getByLabelText("$ 20.000", { exact: true })).toHaveValue("2");
    await expect.element(boton("Confirmar conteo")).toBeEnabled();
    expect(router.refresh).toHaveBeenCalled();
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
      await tocar(boton("Confirmar conteo"));
      await expect.element(boton("Volver a contar")).toBeVisible();
      sinDesborde();
    } finally {
      document.documentElement.style.fontSize = "";
    }
  });
});
