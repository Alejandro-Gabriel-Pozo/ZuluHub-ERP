import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { legibleYTocable } from "../../pruebas/ayudas-de-emision";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { ArmazonDeOperacion } from "../sesion/ArmazonDeOperacion";
import {
  armarElEnlaceDeNuevaPromocion,
  armarLaListaDePromociones,
  textosDeLaListaDePromociones,
  type PromocionParaLaPantalla,
} from "./modelo-de-lista-de-promociones";
import { PantallaDeListaDePromociones } from "./PantallaDeListaDePromociones";

/**
 * La lista de promociones en Chromium (maqueta aprobada el 15/12/2026, DEC-CAT-063): cada fila con su nombre, precio y lugares, la marca «Desactivado» y el botón que pide el estado contrario; que
 * cada botón manda SU acción, el doble toque, el botón apagado sin permiso, el motivo del servidor debajo, el estado vacío y axe en 390 y 1280 px.
 */
const P = (n: number) => `0b0b0b0b-1111-4222-8333-44444444444${n}`;
const promocion = (
  n: number,
  nombre: string,
  extra: Partial<PromocionParaLaPantalla> = {},
): PromocionParaLaPantalla => ({
  id: P(n),
  nombre,
  activa: true,
  precio: "18500.000000",
  lugares: 3,
  ...extra,
});
const ok: AccionDeFormulario = () => Promise.resolve({ error: null });

const pantalla = (
  promociones: readonly PromocionParaLaPantalla[],
  puede = true,
  acciones: Record<string, AccionDeFormulario> = {},
) => {
  const filas = armarLaListaDePromociones(promociones, puede, puede, puede);
  return (
    <ArmazonDeOperacion titulo="Promociones" marca="Zulú Pan" empresa="Lácteos del Sur">
      <PantallaDeListaDePromociones
        filas={filas}
        acciones={Object.fromEntries(filas.map((f) => [f.id, acciones[f.id] ?? ok]))}
        nueva={armarElEnlaceDeNuevaPromocion(puede)}
        textos={textosDeLaListaDePromociones()}
      />
    </ArmazonDeOperacion>
  );
};
const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });

afterEach(async () => {
  await page.viewport(390, 844);
});

describe("PantallaDeListaDePromociones", () => {
  it("cada fila dice su nombre, su precio y sus lugares; la desactivada lleva su marca y «Reactivar»", async () => {
    await render(
      pantalla([promocion(1, "Menú ejecutivo"), promocion(2, "Desayuno", { activa: false })]),
    );
    await expect.element(page.getByText("Menú ejecutivo")).toBeVisible();
    await expect.element(page.getByText("$ 18.500,00").first()).toBeVisible();
    await expect.element(page.getByText("Desactivado", { exact: true })).toBeVisible();
    await expect.element(boton("Desactivar")).toBeVisible();
    await expect.element(boton("Reactivar")).toBeVisible();
  });

  it("«Editar» lleva a la pantalla de cada promoción; sin permiso de editar no se ofrece", async () => {
    const filas = armarLaListaDePromociones([promocion(1, "Menú ejecutivo")], true, true, true);
    const { unmount } = await render(
      <ArmazonDeOperacion titulo="Promociones" marca="Zulú Pan" empresa="Lácteos del Sur">
        <PantallaDeListaDePromociones
          filas={filas}
          acciones={{}}
          nueva={null}
          textos={textosDeLaListaDePromociones()}
        />
      </ArmazonDeOperacion>,
    );
    await expect
      .element(page.getByRole("link", { name: "Editar", exact: true }))
      .toHaveAttribute("href", `/catalogo/promociones/${P(1)}`);
    await unmount();
    const sin = armarLaListaDePromociones([promocion(1, "Menú ejecutivo")], true, true, false);
    await render(
      <ArmazonDeOperacion titulo="Promociones" marca="Zulú Pan" empresa="Lácteos del Sur">
        <PantallaDeListaDePromociones
          filas={sin}
          acciones={{}}
          nueva={null}
          textos={textosDeLaListaDePromociones()}
        />
      </ArmazonDeOperacion>,
    );
    expect(page.getByRole("link", { name: "Editar", exact: true }).elements()).toHaveLength(0);
  });

  it("el único botón pleno es «Nueva promoción»; «Editar» es secundario", async () => {
    await render(pantalla([promocion(1, "Menú ejecutivo"), promocion(2, "Merienda")]));
    const plenos = document.querySelectorAll('[data-variante="primaria"]');
    expect([...plenos].map((e) => e.textContent)).toEqual(["Nueva promoción"]);
    for (const editar of page.getByRole("link", { name: "Editar" }).elements())
      expect(editar.getAttribute("data-variante")).toBe("secundaria");
  });

  it("sin promociones sale «Todavía no hay promociones.» y «Nueva promoción»; sin permiso, solo el aviso", async () => {
    const { unmount } = await render(pantalla([]));
    await expect.element(page.getByText("Todavía no hay promociones.")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Nueva promoción" }))
      .toHaveAttribute("href", "/catalogo/promociones/nueva");
    await unmount();
    await render(pantalla([], false));
    expect(page.getByRole("link", { name: "Nueva promoción" }).elements()).toHaveLength(0);
  });

  it("axe, tamaños y sin desborde en 390 y 1280 px", async () => {
    for (const [ancho, alto] of [
      [390, 900],
      [1280, 700],
    ] as const) {
      await page.viewport(ancho, alto);
      const { unmount } = await render(
        pantalla([promocion(1, "Menú ejecutivo"), promocion(2, "Desayuno", { activa: false })]),
      );
      expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
      legibleYTocable();
      await unmount();
    }
  });

  it("en el celular cada fila es una tarjeta que no se corta, con «Lugares N»; sigue siendo una tabla para el lector de pantalla", async () => {
    await page.viewport(390, 900);
    await render(
      pantalla([promocion(1, "Menú ejecutivo con un nombre bien largo para el celular")]),
    );
    const fila = document.querySelector("tbody tr") as HTMLElement;
    expect(getComputedStyle(fila).display).toBe("grid");
    for (const control of fila.querySelectorAll("a, button")) {
      expect(control.getBoundingClientRect().right).toBeLessThanOrEqual(390);
    }
    await expect.element(page.getByRole("table")).toBeInTheDocument();
    expect(page.getByRole("columnheader", { name: "Lugares" }).elements()).toHaveLength(1);
    expect(page.getByRole("rowheader").elements()).toHaveLength(1);
    expect((fila.querySelector("td:nth-of-type(2)") as HTMLElement).innerText).toBe("Lugares 3");
  });

  it("en la computadora sigue la tabla, sin repetir «Lugares» en las filas", async () => {
    await page.viewport(1280, 700);
    await render(pantalla([promocion(1, "Menú ejecutivo")]));
    const fila = document.querySelector("tbody tr") as HTMLElement;
    expect(getComputedStyle(fila).display).toBe("table-row");
    expect((fila.querySelector("td:nth-of-type(2)") as HTMLElement).innerText).toBe("3");
  });

  it("cada botón manda SU acción, la de su promoción", async () => {
    const primera = vi.fn(ok);
    const segunda = vi.fn(ok);
    await render(
      pantalla([promocion(1, "Menú"), promocion(2, "Desayuno", { activa: false })], true, {
        [P(1)]: primera,
        [P(2)]: segunda,
      }),
    );
    tocar(boton("Desactivar"));
    await vi.waitFor(() => expect(primera).toHaveBeenCalledTimes(1));
    expect(segunda).not.toHaveBeenCalled();
    tocar(boton("Reactivar"));
    await vi.waitFor(() => expect(segunda).toHaveBeenCalledTimes(1));
    expect(primera).toHaveBeenCalledTimes(1);
  });

  it("el segundo toque no manda un segundo envío", async () => {
    let liberar: () => void = () => undefined;
    const accion = vi.fn(async () => {
      await new Promise<void>((r) => {
        liberar = r;
      });
      return { error: null };
    });
    await render(pantalla([promocion(1, "Menú")], true, { [P(1)]: accion }));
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
    await render(pantalla([promocion(1, "Menú")], false, { [P(1)]: accion }));
    await expect.element(boton("Desactivar")).toBeDisabled();
    expect(accion).not.toHaveBeenCalled();
  });

  it("el rechazo del servidor sale debajo del botón de su fila, con el mensaje genérico", async () => {
    const rechazo: AccionDeFormulario = () =>
      Promise.resolve({ error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") });
    await render(pantalla([promocion(1, "Menú")], true, { [P(1)]: rechazo }));
    tocar(boton("Desactivar"));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
  });
});
