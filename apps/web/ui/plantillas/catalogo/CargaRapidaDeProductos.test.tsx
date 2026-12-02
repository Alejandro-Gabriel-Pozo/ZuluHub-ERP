import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  errorDeCodigo,
  type ErrorPublico,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { legibleYTocable } from "../../pruebas/ayudas-de-emision";
import { CargaRapidaDeProductos, type ResultadoDeLaCarga } from "./CargaRapidaDeProductos.cliente";
import { armarLaCargaRapida } from "./modelo-de-carga-rapida";

/**
 * La carga rápida de productos en Chromium (DEC-PRO-013): una fila para empezar con «Materia prima» y «Unidad» de partida; «Agregar» y «Quitar»; «Guardar» manda cada fila con su clave de creación y
 * SOLO las que tienen nombre; las guardadas salen y la que falló queda marcada con su error y lo escrito; reintentar manda la MISMA clave; el doble toque manda un solo pedido; la sin controlar queda con
 * el aviso; el teclado y axe en 390 y 1280 px.
 */
const ok = { error: null, producto: { sinControlar: false } } as const;
const ERROR: ErrorPublico = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

const pantalla = (guardar: (filas: readonly unknown[]) => Promise<ResultadoDeLaCarga>) => (
  <CargaRapidaDeProductos carga={armarLaCargaRapida()} guardar={guardar} />
);
const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });
const nombres = () => page.getByLabelText("Nombre", { exact: true });
const enviado = (mock: ReturnType<typeof vi.fn>, llamada = 0) =>
  mock.mock.calls[llamada]?.[0] as Record<string, string>[];

afterEach(async () => {
  await page.viewport(390, 844);
});

describe("CargaRapidaDeProductos", () => {
  it("arranca con una fila: «Materia prima», «Unidad» y sin nombre; «Guardar» apagado hasta escribir uno", async () => {
    await render(pantalla(() => Promise.resolve({ error: null, filas: [] })));
    await expect
      .element(page.getByLabelText("¿Qué es?", { exact: true }))
      .toHaveValue("MATERIA_PRIMA");
    await expect.element(page.getByLabelText("Unidad", { exact: true })).toHaveValue("UNIDAD");
    await expect.element(nombres()).toHaveValue("");
    await expect.element(boton("Guardar")).toBeDisabled();
    await userEvent.fill(nombres(), "Harina");
    await expect.element(boton("Guardar")).toBeEnabled();
  });

  it("«Agregar» suma una fila con el foco en su primer campo; «Quitar» la saca; con una sola fila «Quitar» está apagado", async () => {
    await render(pantalla(() => Promise.resolve({ error: null, filas: [] })));
    await expect.element(boton("Quitar")).toBeDisabled();
    await userEvent.click(boton("Agregar"));
    expect(page.getByLabelText("Nombre", { exact: true }).elements()).toHaveLength(2);
    expect(document.activeElement).toBe(
      page.getByLabelText("¿Qué es?", { exact: true }).elements()[1],
    );
    await userEvent.click(page.getByRole("button", { name: "Quitar" }).nth(1));
    expect(page.getByLabelText("Nombre", { exact: true }).elements()).toHaveLength(1);
  });

  it("«Guardar» manda cada fila con su clave de creación, la clase, la unidad y el nombre, y solo las que tienen nombre", async () => {
    const guardar = vi.fn(() => Promise.resolve({ error: null, filas: [ok, ok] }));
    await render(pantalla(guardar));
    await userEvent.fill(nombres().first(), "Harina 000");
    await userEvent.selectOptions(
      page.getByLabelText("Unidad", { exact: true }).first(),
      "KILOGRAMO",
    );
    await userEvent.click(boton("Agregar"));
    await userEvent.click(boton("Agregar"));
    await userEvent.selectOptions(
      page.getByLabelText("¿Qué es?", { exact: true }).nth(2),
      "REVENTA",
    );
    await userEvent.fill(nombres().nth(2), "Gaseosa");
    await userEvent.click(boton("Guardar"));
    await vi.waitFor(() => {
      expect(guardar).toHaveBeenCalledTimes(1);
    });
    const filas = enviado(guardar as unknown as ReturnType<typeof vi.fn>);
    expect(filas).toHaveLength(2);
    expect(filas[0]).toMatchObject({
      claseDeUso: "MATERIA_PRIMA",
      unidadBaseId: "KILOGRAMO",
      nombre: "Harina 000",
    });
    expect(filas[1]).toMatchObject({
      claseDeUso: "REVENTA",
      unidadBaseId: "UNIDAD",
      nombre: "Gaseosa",
    });
    for (const f of filas) {
      expect(Object.keys(f).sort()).toEqual([
        "claseDeUso",
        "claveDeCreacion",
        "nombre",
        "unidadBaseId",
      ]);
      expect(f["claveDeCreacion"]).toMatch(/^[0-9a-f-]{36}$/);
    }
    expect(filas[0]?.["claveDeCreacion"]).not.toBe(filas[1]?.["claveDeCreacion"]);
  });

  it("las filas guardadas salen; la que falló queda marcada con su error y lo escrito; reintentar manda la MISMA clave de creación", async () => {
    const guardar = vi
      .fn<(filas: readonly unknown[]) => Promise<ResultadoDeLaCarga>>()
      .mockResolvedValueOnce({ error: null, filas: [ok, { error: ERROR }, ok] })
      .mockResolvedValueOnce({ error: null, filas: [ok] });
    await render(pantalla(guardar));
    await userEvent.fill(nombres().first(), "Harina");
    await userEvent.click(boton("Agregar"));
    await userEvent.fill(nombres().nth(1), "Sal");
    await userEvent.click(boton("Agregar"));
    await userEvent.fill(nombres().nth(2), "Azúcar");
    await userEvent.click(boton("Guardar"));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(page.getByLabelText("Nombre", { exact: true }).elements()).toHaveLength(1);
    await expect.element(nombres()).toHaveValue("Sal");
    await userEvent.click(boton("Guardar"));
    await vi.waitFor(() => {
      expect(guardar).toHaveBeenCalledTimes(2);
    });
    const primera = guardar.mock.calls[0]?.[0] as Record<string, string>[];
    const segunda = guardar.mock.calls[1]?.[0] as Record<string, string>[];
    expect(segunda).toHaveLength(1);
    expect(segunda[0]?.["claveDeCreacion"]).toBe(primera[1]?.["claveDeCreacion"]);
  });

  it("la fila guardada pero sin controlar el stock queda con el aviso", async () => {
    const guardar = () =>
      Promise.resolve({
        error: null,
        filas: [{ error: null, producto: { sinControlar: true } }],
      } as const);
    await render(pantalla(guardar));
    await userEvent.fill(nombres(), "Harina");
    await userEvent.click(boton("Guardar"));
    await expect.element(page.getByText("Se creó sin controlar el stock")).toBeVisible();
    await expect.element(nombres()).toHaveValue("Harina");
  });

  it("un error del pedido entero sale debajo y no pierde nada de lo escrito", async () => {
    await render(pantalla(() => Promise.resolve({ error: ERROR })));
    await userEvent.fill(nombres(), "Harina");
    await userEvent.click(boton("Guardar"));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await expect.element(nombres()).toHaveValue("Harina");
  });

  it("si todas se guardaron queda una fila en blanco para seguir cargando", async () => {
    await render(pantalla(() => Promise.resolve({ error: null, filas: [ok] })));
    await userEvent.fill(nombres(), "Harina");
    await userEvent.click(boton("Guardar"));
    await expect.element(nombres()).toHaveValue("");
    await expect.element(boton("Guardar")).toBeDisabled();
  });

  it("IDEMPOTENCIA: el doble toque en «Guardar» manda un solo pedido", async () => {
    let liberar: () => void = () => undefined;
    const guardar = vi.fn(
      () =>
        new Promise<ResultadoDeLaCarga>((resolver) => {
          liberar = () => {
            resolver({ error: null, filas: [ok] });
          };
        }),
    );
    await render(pantalla(guardar));
    await userEvent.fill(nombres(), "Harina");
    tocar(boton("Guardar"));
    tocar(boton("Guardar"));
    await vi.waitFor(() => {
      expect(guardar).toHaveBeenCalledTimes(1);
    });
    liberar();
  });

  it("axe, tamaños y sin desborde con varias filas y errores, en 390 y 1280 px", async () => {
    for (const [ancho, alto] of [
      [390, 1600],
      [1280, 1200],
    ] as const) {
      await page.viewport(ancho, alto);
      const { unmount } = await render(
        pantalla(() => Promise.resolve({ error: null, filas: [{ error: ERROR }, ok] })),
      );
      await userEvent.fill(nombres(), "Harina");
      await userEvent.click(boton("Agregar"));
      await userEvent.fill(nombres().nth(1), "Sal");
      await userEvent.click(boton("Guardar"));
      await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      legibleYTocable();
      await unmount();
    }
  });
});
