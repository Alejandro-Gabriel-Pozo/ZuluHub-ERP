import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../../pruebas/ayudas";
import type { AccionDeFormulario } from "../../../patrones/FormularioDeAccion.cliente";
import { PantallaDeRubrosDeGasto } from "./PantallaDeRubrosDeGasto";
import type { RubroDeLaLista, TextosDeRubrosDeGasto } from "./modelo-de-rubros-de-gasto";

/**
 * «Rubros de gasto» (Compras GS-1) en un navegador real: el campo «Nuevo rubro» con «Guardar» apagado mientras esté vacío, lo que viaja a la acción (solo el nombre), el doble toque (un solo envío), el aviso
 * «Ya existe un rubro con ese nombre» debajo del campo, «Desactivar» en cada rubro activo y la marca «Desactivado» sin botón en los desactivados. Sin violaciones de accesibilidad (axe).
 */
const textos: TextosDeRubrosDeGasto = {
  titulo: "Rubros de gasto",
  nuevo: "Nuevo rubro",
  guardar: "Guardar",
  desactivar: "Desactivar",
  desactivado: "Desactivado",
};
/** Como los trae el servidor: por nombre; el desactivado «Bancarios» está en el medio y la pantalla lo pasa al final. */
const RUBROS: readonly RubroDeLaLista[] = [
  { id: "c", nombre: "Alquiler", activo: true, version: 3 },
  { id: "a", nombre: "Bancarios", activo: false, version: 2 },
  { id: "b", nombre: "Electricidad", activo: true, version: 1 },
];
const YA_EXISTE = {
  codigo: "COMPRAS_RUBRO_YA_EXISTE",
  clave: "compras.rubro.ya_existe",
  presentacion: "AVISO",
} as never;
const GENERICO = {
  codigo: "COMPRAS_ACCION_NO_PERMITIDA",
  clave: "compras.error.sin_permiso",
  presentacion: "AVISO",
} as never;
type Accion = AccionDeFormulario;

const ninguna: Accion = () => Promise.resolve({ error: null });

describe("PantallaDeRubrosDeGasto", () => {
  it("el campo «Nuevo rubro» vacío con «Guardar» apagado; la lista con los activos primero; sin violaciones de accesibilidad", async () => {
    await render(
      <PantallaDeRubrosDeGasto
        rubros={RUBROS}
        textos={textos}
        accionDeAlta={ninguna}
        accionDeDesactivar={() => ninguna}
      />,
    );
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    await expect.element(page.getByLabelText("Nuevo rubro")).toHaveValue("");
    await expect.element(page.getByRole("button", { name: "Guardar" })).toBeDisabled();
    const items = page.getByRole("listitem").elements();
    expect(items.map((i) => i.textContent?.replace(/Desactivar|Desactivado/, "").trim())).toEqual([
      "Alquiler",
      "Electricidad",
      "Bancarios",
    ]);
  });

  it("«Desactivar» en cada activo (dos); el desactivado muestra «Desactivado» y no tiene botón", async () => {
    await render(
      <PantallaDeRubrosDeGasto
        rubros={RUBROS}
        textos={textos}
        accionDeAlta={ninguna}
        accionDeDesactivar={() => ninguna}
      />,
    );
    expect(page.getByRole("button", { name: "Desactivar" }).elements()).toHaveLength(2);
    await expect.element(page.getByText("Desactivado")).toBeVisible();
    const filaDelDesactivado = page.getByRole("listitem").elements()[2];
    expect(filaDelDesactivado?.textContent).toContain("Bancarios");
    expect(filaDelDesactivado?.textContent).toContain("Desactivado");
    expect(filaDelDesactivado?.querySelector("button")).toBeNull();
  });

  it("al escribir se enciende «Guardar» y manda solo el nombre; el doble toque es un solo envío", async () => {
    let liberar: () => void = () => undefined;
    const alta = vi.fn<Accion>(async () => {
      await new Promise<void>((r) => {
        liberar = r;
      });
      return { error: null };
    });
    await render(
      <PantallaDeRubrosDeGasto
        rubros={[]}
        textos={textos}
        accionDeAlta={alta}
        accionDeDesactivar={() => ninguna}
      />,
    );
    await userEvent.fill(page.getByLabelText("Nuevo rubro"), "Honorarios");
    const guardar = page.getByRole("button", { name: "Guardar" });
    await expect.element(guardar).toBeEnabled();
    tocar(guardar);
    await expect.element(guardar).toHaveAttribute("aria-busy", "true");
    tocar(guardar);
    tocar(guardar);
    await vi.waitFor(() => expect(alta).toHaveBeenCalledTimes(1));
    liberar();
    const datos = alta.mock.calls[0]?.[1] as FormData;
    expect([...datos.keys()]).toEqual(["nombre"]);
    expect(datos.get("nombre")).toBe("Honorarios");
    expect(alta).toHaveBeenCalledTimes(1);
  });

  it("un nombre repetido vuelve con «Ya existe un rubro con ese nombre» y el resto de los errores, con el genérico", async () => {
    const alta = vi
      .fn<Accion>()
      .mockResolvedValueOnce({ error: YA_EXISTE })
      .mockResolvedValueOnce({ error: GENERICO });
    await render(
      <PantallaDeRubrosDeGasto
        rubros={[]}
        textos={textos}
        accionDeAlta={alta}
        accionDeDesactivar={() => ninguna}
      />,
    );
    await userEvent.fill(page.getByLabelText("Nuevo rubro"), "Electricidad");
    tocar(page.getByRole("button", { name: "Guardar" }));
    await expect.element(page.getByText("Ya existe un rubro con ese nombre")).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    tocar(page.getByRole("button", { name: "Guardar" }));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
  });

  it("«Desactivar» llama a la acción de ese rubro (con lo que la página ligó) y un error sale en su fila", async () => {
    const acciones = new Map(
      RUBROS.map((r) => [r.id, vi.fn<Accion>().mockResolvedValue({ error: GENERICO })]),
    );
    await render(
      <PantallaDeRubrosDeGasto
        rubros={RUBROS}
        textos={textos}
        accionDeAlta={ninguna}
        accionDeDesactivar={(rubro) => acciones.get(rubro.id) ?? ninguna}
      />,
    );
    const filaDeAlquiler = page.getByRole("listitem").elements()[0] as HTMLElement;
    tocar(page.elementLocator(filaDeAlquiler.querySelector("button") as HTMLButtonElement));
    await vi.waitFor(() => expect(acciones.get("c")).toHaveBeenCalledTimes(1));
    expect(acciones.get("b")).not.toHaveBeenCalled();
    expect(acciones.get("a")).not.toHaveBeenCalled();
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
  });
});
