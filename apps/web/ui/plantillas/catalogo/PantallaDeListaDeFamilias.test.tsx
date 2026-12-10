import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { estaAntesDeLaLista, tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { legibleYTocable } from "../../pruebas/ayudas-de-emision";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { ArmazonDeOperacion } from "../sesion/ArmazonDeOperacion";
import {
  armarElEnlaceDeNuevaFamilia,
  armarLaListaDeFamilias,
  type FamiliaParaLaPantalla,
} from "./modelo-de-familias";
import { PantallaDeListaDeFamilias } from "./PantallaDeListaDeFamilias";

/**
 * La lista de familias en Chromium (maqueta `familias.html`, vista «Lista»): cada fila con su nombre, cuántos productos tiene, la marca «Desactivado» y el botón que pide el estado contrario; que cada
 * botón manda SU acción, el doble toque, el botón apagado sin permiso, el motivo del servidor debajo y axe en 390 y 1280 px.
 */
const F = (n: number) => `0b0b0b0b-1111-4222-8333-44444444444${n}`;
const familia = (
  n: number,
  nombre: string,
  extra: Partial<FamiliaParaLaPantalla> = {},
): FamiliaParaLaPantalla => ({
  id: F(n),
  nombre,
  activa: true,
  version: 2,
  miembros: 3,
  ...extra,
});
const ok: AccionDeFormulario = () => Promise.resolve({ error: null });

const conArmazon = (hijo: React.ReactNode) => (
  <ArmazonDeOperacion titulo="Familias" marca="Zulú Pan" empresa="Lácteos del Sur">
    {hijo}
  </ArmazonDeOperacion>
);
const pantalla = (
  familias: readonly FamiliaParaLaPantalla[],
  puede = true,
  acciones: Record<string, AccionDeFormulario> = {},
) => {
  const filas = armarLaListaDeFamilias(familias, puede);
  return conArmazon(
    <PantallaDeListaDeFamilias
      filas={filas}
      acciones={Object.fromEntries(filas.map((f) => [f.id, acciones[f.id] ?? ok]))}
      nueva={armarElEnlaceDeNuevaFamilia(puede)}
    />,
  );
};
const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });

afterEach(async () => {
  await page.viewport(390, 844);
});

describe("PantallaDeListaDeFamilias", () => {
  it("«Nueva familia» está arriba de la lista, antes de «Cafés»", async () => {
    await render(pantalla([familia(1, "Cafés")]));
    const accion = page.getByRole("link", { name: "Nueva familia" }).element();
    const primera = page.getByText("Cafés", { exact: true }).first().element();
    expect(estaAntesDeLaLista(accion, primera)).toBe(true);
  });

  it("«Nueva familia» lleva al alta; sin permiso no se ofrece", async () => {
    const { unmount } = await render(pantalla([familia(1, "Cafés")]));
    await expect
      .element(page.getByRole("link", { name: "Nueva familia" }))
      .toHaveAttribute("href", "/catalogo/familias/nueva");
    await unmount();
    await render(pantalla([familia(1, "Cafés")], false));
    expect(page.getByRole("link", { name: "Nueva familia" }).elements()).toHaveLength(0);
  });

  it("axe, tamaños y sin desborde en 390 y 1280 px", async () => {
    for (const [ancho, alto] of [
      [390, 900],
      [1280, 700],
    ] as const) {
      await page.viewport(ancho, alto);
      const { unmount } = await render(
        pantalla([familia(1, "Cafés"), familia(2, "Postres", { activa: false, miembros: 1 })]),
      );
      expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
      legibleYTocable();
      await unmount();
    }
  });

  it("cada fila dice su nombre y cuántos productos tiene (en singular y en plural); la activa lleva «Desactivar» y la desactivada su marca y «Reactivar»", async () => {
    await render(
      pantalla([familia(1, "Cafés"), familia(2, "Postres", { activa: false, miembros: 1 })]),
    );
    await expect.element(page.getByText("Cafés")).toBeVisible();
    await expect.element(page.getByText("3 productos")).toBeVisible();
    await expect.element(page.getByText("Postres")).toBeVisible();
    await expect.element(page.getByText("1 producto", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Desactivado", { exact: true })).toBeVisible();
    await expect.element(boton("Desactivar")).toBeVisible();
    await expect.element(boton("Reactivar")).toBeVisible();
  });

  it("cada botón manda SU acción, la de su familia", async () => {
    const cafes = vi.fn(ok);
    const postres = vi.fn(ok);
    await render(
      pantalla([familia(1, "Cafés"), familia(2, "Postres", { activa: false })], true, {
        [F(1)]: cafes,
        [F(2)]: postres,
      }),
    );
    tocar(boton("Desactivar"));
    await vi.waitFor(() => expect(cafes).toHaveBeenCalledTimes(1));
    expect(postres).not.toHaveBeenCalled();
    tocar(boton("Reactivar"));
    await vi.waitFor(() => expect(postres).toHaveBeenCalledTimes(1));
    expect(cafes).toHaveBeenCalledTimes(1);
  });

  it("el segundo toque no manda un segundo envío", async () => {
    let liberar: () => void = () => undefined;
    const accion = vi.fn(async () => {
      await new Promise<void>((r) => {
        liberar = r;
      });
      return { error: null };
    });
    await render(pantalla([familia(1, "Cafés")], true, { [F(1)]: accion }));
    tocar(boton("Desactivar"));
    await expect.element(boton("Desactivar")).toHaveAttribute("aria-busy", "true");
    tocar(boton("Desactivar"));
    tocar(boton("Desactivar"));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    liberar();
    await expect.element(boton("Desactivar")).not.toHaveAttribute("aria-busy", "true");
    expect(accion).toHaveBeenCalledTimes(1);
  });

  it("sin permiso los botones salen apagados y no mandan nada", async () => {
    const accion = vi.fn(ok);
    await render(pantalla([familia(1, "Cafés")], false, { [F(1)]: accion }));
    await expect.element(boton("Desactivar")).toBeDisabled();
    expect(accion).not.toHaveBeenCalled();
  });

  it("el rechazo del servidor sale debajo del botón de su fila, con el mensaje genérico", async () => {
    const rechazo: AccionDeFormulario = () =>
      Promise.resolve({ error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") });
    await render(pantalla([familia(1, "Cafés")], true, { [F(1)]: rechazo }));
    tocar(boton("Desactivar"));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
  });
});
