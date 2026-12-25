import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { estaAntesDeLaLista } from "../../pruebas/ayudas";
import { MEDIDAS_DE_PRUEBA } from "../../pruebas/ayudas-de-mesas";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { PantallaDeListaDeMesas } from "./PantallaDeListaDeMesas";
import { armarLaListaDeMesas, type MesaDeLaLista } from "./modelo-de-mesas";

/**
 * La lista de mesas en Chromium: «Agregar mesa» está arriba de las mesas, no después de toda la lista (hallazgo H16 del informe de Usuario 0), y sin permiso no se ofrece.
 */
const ok: AccionDeFormulario = () => Promise.resolve({ error: null });

const mesa = (numero: number): MesaDeLaLista => ({
  id: `0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a${String(numero).padStart(2, "0")}`,
  numero,
  forma: "REDONDA",
  tamano: "CHICA",
  columna: numero,
  fila: 1,
  activa: true,
  version: 1,
  sillas: 4,
});

const pantalla = (puedeAdministrar: boolean) => (
  <PantallaDeListaDeMesas
    lista={armarLaListaDeMesas(
      [mesa(1), mesa(2), mesa(3)],
      puedeAdministrar,
      MEDIDAS_DE_PRUEBA,
      {},
      null,
    )}
    accionDeEstado={() => ok}
  />
);

afterEach(async () => {
  await page.viewport(390, 844);
});

describe("PantallaDeListaDeMesas", () => {
  it("«Agregar mesa» está arriba de la lista, antes de «Mesa 1»", async () => {
    await render(pantalla(true));
    const accion = page.getByRole("link", { name: "Agregar mesa" }).element();
    expect(accion.getAttribute("href")).toBe("/salon/mesas/nueva");
    const primera = page.getByText("Mesa 1", { exact: true }).first().element();
    expect(estaAntesDeLaLista(accion, primera)).toBe(true);
  });

  it("sin permiso para administrar no se ofrece «Agregar mesa»", async () => {
    await render(pantalla(false));
    expect(page.getByRole("link", { name: "Agregar mesa" }).elements()).toHaveLength(0);
  });
});

describe("un solo botón lleno", () => {
  it.each([
    [true, "Agregar mesa"],
    [false, "Editor"],
  ])("con «Agregar mesa» = %s el lleno es «%s»", async (puede, lleno) => {
    await render(
      <PantallaDeListaDeMesas
        lista={armarLaListaDeMesas([mesa(1)], puede, MEDIDAS_DE_PRUEBA, {}, null)}
        enlaceAlEditor={{ texto: "Editor", href: "/salon/plano" }}
        accionDeEstado={() => ok}
      />,
    );
    expect(
      [...document.querySelectorAll('a[data-variante="primaria"]')].map((e) => e.textContent),
    ).toEqual([lleno]);
  });
});
