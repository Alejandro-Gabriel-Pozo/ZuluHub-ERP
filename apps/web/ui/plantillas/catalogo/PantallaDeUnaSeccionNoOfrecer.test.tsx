import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { legibleYTocable } from "../../pruebas/ayudas-de-emision";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { AccionDeOferta } from "./ListaDeProductosDeSeccion.cliente";
import { PantallaDeUnaSeccion } from "./PantallaDeUnaSeccion";
import {
  armarUnaSeccion,
  type FueraDeLaCartaDeLaSeccion,
  type UnaSeccionDeLaPantalla,
} from "./modelo-de-secciones";

/**
 * «No ofrecer hoy» en la pantalla de una sección, en Chromium (maqueta aprobada `maqueta-ocultar-orden` v6): cada producto con su botón y, si hoy no se ofrece, su aviso «No se ofrece hoy» y «Volver a ofrecer»; que
 * cada botón manda SU acción con SU producto y el nombre que dice el estado que se quiere (no la de «Quitar»), el segundo toque, el botón apagado sin permiso o sin local, el motivo del servidor debajo con el patrón
 * común, el nombre accesible con el nombre del producto (sin textos nuevos), el teclado y axe, 16 px y 48 px en 390 y 1280 px. Previene: un botón que sacara de la carta a otro producto, dos envíos por un doble
 * toque, un «Quitar» disparado por «No ofrecer hoy» (comparten formulario) y botones iguales que el lector de pantalla no distingue.
 */
const CAFES = { id: "s-1", nombre: "Cafés", activa: true, version: 3 };
const dato: UnaSeccionDeLaPantalla = {
  seccion: CAFES,
  productos: [
    { id: "p1", nombre: "Cortado", version: 4 },
    { id: "p2", nombre: "Espresso", version: 9 },
  ],
  siguiente: null,
};
const ok: AccionDeFormulario = () => Promise.resolve({ error: null });
const okOferta: AccionDeOferta = () => Promise.resolve({ error: null });
const FUERA = (ids: string[] = [], extra: Partial<FueraDeLaCartaDeLaSeccion> = {}) => ({
  productoIds: new Set(ids),
  hayLocal: true,
  puede: true,
  ...extra,
});

const pantalla = (
  fuera: FueraDeLaCartaDeLaSeccion | null = FUERA(),
  accionDeOferta: AccionDeOferta | undefined = okOferta,
  accionDeQuitar: AccionDeFormulario = ok,
) => (
  <PantallaDeUnaSeccion
    seccion={armarUnaSeccion(dato, true, {}, fuera)}
    accionDeEstado={ok}
    accionDeQuitar={accionDeQuitar}
    {...(accionDeOferta === undefined ? {} : { accionDeOferta })}
  />
);
const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });
const datosDe = (accion: { mock: { calls: unknown[][] } }, llamada = 0): [string, unknown][] => [
  ...(accion.mock.calls[llamada]?.[1] as FormData).entries(),
];

afterEach(async () => {
  await page.viewport(390, 844);
});

describe("PantallaDeUnaSeccion: «No ofrecer hoy»", () => {
  it("axe, tamaños y sin desborde en 390 y 1280 px, con productos que se ofrecen y uno que no", async () => {
    for (const [ancho, alto] of [
      [390, 1200],
      [1280, 900],
    ] as const) {
      await page.viewport(ancho, alto);
      const { unmount } = await render(pantalla(FUERA(["p2"])));
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      legibleYTocable();
      await unmount();
    }
  });

  it("en el celular cada producto es una sola fila: «No ofrecer hoy» y «Quitar» a la misma altura que el nombre", async () => {
    await page.viewport(390, 844);
    await render(pantalla(FUERA(["p2"])));
    const filas = [...document.querySelectorAll("li")];
    expect(filas.length).toBeGreaterThan(0);
    for (const li of filas) {
      const [ofrecer, quitar] = [...li.querySelectorAll("button")].map((b) =>
        b.getBoundingClientRect(),
      ) as [DOMRect, DOMRect];
      const nombre = li.querySelector("span[id]") as HTMLElement;
      const centro = (r: DOMRect) => r.top + r.height / 2;
      expect(Math.abs(centro(ofrecer) - centro(quitar))).toBeLessThan(2);
      expect(Math.abs(centro(nombre.getBoundingClientRect()) - centro(quitar))).toBeLessThan(2);
    }
  });

  it("cada producto lleva su botón; el que no se ofrece hoy dice «No se ofrece hoy», sigue en su lugar y ofrece «Volver a ofrecer»", async () => {
    await render(pantalla(FUERA(["p2"])));
    await expect.element(boton("No ofrecer hoy Cortado")).toBeVisible();
    await expect.element(boton("Volver a ofrecer Espresso")).toBeVisible();
    expect(page.getByText("No se ofrece hoy").elements()).toHaveLength(1);
    expect([...document.querySelectorAll("li")].map((li) => li.textContent)).toEqual([
      "CortadoNo ofrecer hoyQuitar",
      "EspressoNo se ofrece hoyVolver a ofrecerQuitar",
    ]);
  });

  it("el texto visible es solo «No ofrecer hoy» (el nombre del producto lo lee el lector de pantalla)", async () => {
    await render(pantalla());
    expect(boton("No ofrecer hoy Cortado").element().textContent).toBe("No ofrecer hoy");
  });

  it("«No ofrecer hoy» manda SU acción con el producto tocado y el estado que se quiere (fuera), y no dispara «Quitar»", async () => {
    const oferta = vi.fn(okOferta);
    const quitar = vi.fn(ok);
    await render(pantalla(FUERA(), oferta, quitar));
    tocar(boton("No ofrecer hoy Espresso"));
    await vi.waitFor(() => expect(oferta).toHaveBeenCalledTimes(1));
    expect(oferta.mock.calls).toEqual([["p2", true]]);
    expect(quitar).not.toHaveBeenCalled();
  });

  it("«Volver a ofrecer» manda el producto con el estado contrario (se ofrece)", async () => {
    const oferta = vi.fn(okOferta);
    await render(pantalla(FUERA(["p1"]), oferta));
    tocar(boton("Volver a ofrecer Cortado"));
    await vi.waitFor(() => expect(oferta).toHaveBeenCalledTimes(1));
    expect(oferta.mock.calls).toEqual([["p1", false]]);
  });

  it("«Quitar» sigue mandando SU acción con SU producto, sin tocar la de «No ofrecer hoy»", async () => {
    const oferta = vi.fn(okOferta);
    const quitar = vi.fn(ok);
    await render(pantalla(FUERA(), oferta, quitar));
    tocar(boton("Quitar Cortado"));
    await vi.waitFor(() => expect(quitar).toHaveBeenCalledTimes(1));
    expect(datosDe(quitar)).toEqual([["quitar", "p1"]]);
    expect(oferta).not.toHaveBeenCalled();
  });

  it("el segundo toque no manda un segundo envío (y mientras corre, tampoco «Quitar»)", async () => {
    let liberar: () => void = () => undefined;
    const oferta = vi.fn<AccionDeOferta>(async () => {
      await new Promise<void>((r) => {
        liberar = r;
      });
      return { error: null };
    });
    const quitar = vi.fn(ok);
    await render(pantalla(FUERA(), oferta, quitar));
    tocar(boton("No ofrecer hoy Cortado"));
    await vi.waitFor(() => expect(oferta).toHaveBeenCalledTimes(1));
    tocar(boton("No ofrecer hoy Cortado"));
    tocar(boton("No ofrecer hoy Espresso"));
    tocar(boton("Quitar Cortado"));
    liberar();
    await vi.waitFor(() => expect(document.querySelector("[aria-disabled=true]")).toBeNull());
    expect(oferta).toHaveBeenCalledTimes(1);
    expect(quitar).not.toHaveBeenCalled();
  });

  it("el rechazo del servidor sale debajo con el patrón común y el producto queda como estaba", async () => {
    const rechazo: AccionDeOferta = () =>
      Promise.resolve({ error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") });
    await render(pantalla(FUERA(), rechazo));
    tocar(boton("No ofrecer hoy Cortado"));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await expect.element(boton("No ofrecer hoy Cortado")).toBeEnabled();
    expect(page.getByText("No se ofrece hoy").elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin permiso o sin un local los botones salen apagados y no mandan nada", async () => {
    const oferta = vi.fn(okOferta);
    for (const fuera of [FUERA([], { puede: false }), FUERA([], { hayLocal: false })]) {
      const { unmount } = await render(pantalla(fuera, oferta));
      await expect.element(boton("No ofrecer hoy Cortado")).toBeDisabled();
      tocar(boton("No ofrecer hoy Cortado"));
      await unmount();
    }
    expect(oferta).not.toHaveBeenCalled();
  });

  it("sin la lectura de lo que está fuera de la carta (o sin acción) la sección no ofrece el botón", async () => {
    await render(pantalla(null));
    expect(document.body.textContent).not.toContain("No ofrecer hoy");
    await render(pantalla(FUERA(), undefined));
    expect(page.getByRole("button", { name: /No ofrecer hoy/ }).elements()).toHaveLength(2);
  });
});
