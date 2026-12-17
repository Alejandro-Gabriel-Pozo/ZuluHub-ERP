import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { CodigosDeProductos, type ResultadoDeLaAsignacion } from "./CodigosDeProductos.cliente";
import { armarLosCodigos, type ResultadoDeCodigo } from "./modelo-de-codigos-de-producto";

/**
 * «Códigos de producto» en Chromium: una fila por producto con su campo «Código interno»; «Guardar» apagado hasta escribir uno y manda SOLO las filas escritas (sin espacios de los costados); las guardadas
 * salen de lo escrito y las que no, quedan con su motivo y lo escrito; el doble toque manda un solo pedido; el error del pedido entero se ve; la lista vacía dice «Sin resultados»; el teclado y axe en 390 y 1280 px.
 */
const PRODUCTOS = [
  { id: "p1", nombre: "Pan de campo" },
  { id: "p2", nombre: "Medialuna" },
  { id: "p3", nombre: "Café" },
] as const;
const resultados = (...r: ResultadoDeCodigo[]): ResultadoDeLaAsignacion => ({
  error: null,
  resultados: r,
});

const pantalla = (
  guardar: (filas: readonly unknown[]) => Promise<ResultadoDeLaAsignacion>,
  productos: readonly { id: string; nombre: string }[] = PRODUCTOS,
) => <CodigosDeProductos codigos={armarLosCodigos()} productos={productos} guardar={guardar} />;
const boton = () => page.getByRole("button", { name: "Guardar", exact: true });
const campos = () => page.getByLabelText("Código interno", { exact: true });

afterEach(async () => {
  await page.viewport(390, 844);
});

describe("CodigosDeProductos", () => {
  it("muestra una fila por producto con su campo; «Guardar» apagado hasta escribir un código", async () => {
    await render(pantalla(() => Promise.resolve(resultados())));
    expect(campos().elements()).toHaveLength(3);
    for (const p of PRODUCTOS) await expect.element(page.getByText(p.nombre)).toBeVisible();
    await expect.element(boton()).toBeDisabled();
    await userEvent.fill(campos().first(), "PAN-1");
    await expect.element(boton()).toBeEnabled();
  });

  it("«Guardar» manda solo las filas escritas, con el código sin espacios de los costados y en el orden de la pantalla", async () => {
    const guardar = vi.fn<(filas: readonly unknown[]) => Promise<ResultadoDeLaAsignacion>>(() =>
      Promise.resolve(resultados("GUARDADO", "GUARDADO")),
    );
    await render(pantalla(guardar));
    await userEvent.fill(campos().nth(2), " CAF-3 ");
    await userEvent.fill(campos().first(), "PAN-1");
    await userEvent.click(boton());
    await vi.waitFor(() => {
      expect(guardar).toHaveBeenCalledTimes(1);
    });
    expect(guardar.mock.calls[0]?.[0]).toEqual([
      { productoId: "p1", codigo: "PAN-1" },
      { productoId: "p3", codigo: "CAF-3" },
    ]);
  });

  it("lo guardado se borra de lo escrito; la fila que no se guardó queda con lo escrito y su motivo", async () => {
    const guardar = vi.fn(() => Promise.resolve(resultados("GUARDADO", "REPETIDO", "YA_TENIA")));
    await render(pantalla(guardar));
    await userEvent.fill(campos().nth(0), "A");
    await userEvent.fill(campos().nth(1), "B");
    await userEvent.fill(campos().nth(2), "C");
    await userEvent.click(boton());
    await expect.element(page.getByText("Ya existe un producto con ese código")).toBeVisible();
    await expect.element(page.getByText("Ya tenía código")).toBeVisible();
    await expect.element(campos().nth(0)).toHaveValue("");
    await expect.element(campos().nth(1)).toHaveValue("B");
    await expect.element(campos().nth(2)).toHaveValue("C");
    await expect.element(campos().nth(1)).toBeInvalid();
  });

  it("un código inválido o un producto que ya no está salen con el genérico", async () => {
    await render(pantalla(() => Promise.resolve(resultados("INVALIDO", "NO_ENCONTRADO"))));
    await userEvent.fill(campos().nth(0), "mal código");
    await userEvent.fill(campos().nth(1), "OTRO");
    await userEvent.click(boton());
    await expect.element(page.getByText("Esta acción no está permitida").first()).toBeVisible();
    expect(page.getByText("Esta acción no está permitida").elements()).toHaveLength(2);
  });

  it("el doble toque manda un solo pedido", async () => {
    let terminar: (r: ResultadoDeLaAsignacion) => void = () => undefined;
    const guardar = vi.fn(
      () =>
        new Promise<ResultadoDeLaAsignacion>((resolver) => {
          terminar = resolver;
        }),
    );
    await render(pantalla(guardar));
    await userEvent.fill(campos().first(), "PAN-1");
    const b = boton().element() as HTMLButtonElement;
    b.click();
    b.click();
    await vi.waitFor(() => {
      expect(guardar).toHaveBeenCalledTimes(1);
    });
    terminar(resultados("GUARDADO"));
    await vi.waitFor(() => {
      expect(guardar).toHaveBeenCalledTimes(1);
    });
  });

  it("un error del pedido entero se ve y deja lo escrito", async () => {
    await render(
      pantalla(() => Promise.resolve({ error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") })),
    );
    await userEvent.fill(campos().first(), "PAN-1");
    await userEvent.click(boton());
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await expect.element(campos().first()).toHaveValue("PAN-1");
  });

  it("sin productos sin código dice «Sin resultados» y no hay campos ni «Guardar»", async () => {
    await render(pantalla(() => Promise.resolve(resultados()), []));
    await expect.element(page.getByText("Sin resultados")).toBeVisible();
    expect(campos().elements()).toHaveLength(0);
    expect(boton().elements()).toHaveLength(0);
  });

  it("se llega y se usa con el teclado: Tab pasa de un campo al siguiente y a «Guardar»", async () => {
    await render(pantalla(() => Promise.resolve(resultados("GUARDADO"))));
    await userEvent.fill(campos().first(), "PAN-1");
    (campos().first().element() as HTMLElement).focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(campos().nth(1).element());
    await userEvent.tab();
    await userEvent.tab();
    expect(document.activeElement).toBe(boton().element());
  });

  it("cumple la accesibilidad en celular (390 px) y en escritorio (1280 px)", async () => {
    await render(pantalla(() => Promise.resolve(resultados())));
    for (const [ancho, alto] of [
      [390, 844],
      [1280, 800],
    ] as const) {
      await page.viewport(ancho, alto);
      expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    }
  });
});
