import { afterEach, describe, expect, it, vi } from "vitest";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { legibleYTocable } from "../../pruebas/ayudas-de-emision";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { ListaDePlatos } from "./ListaDePlatos.cliente";
import { PantallaDeCartaEnLinea } from "./PantallaDeCartaEnLinea";
import { armarLaCartaEnLinea } from "./modelo-de-carta-en-linea";
import { armarLosPlatos, type PlatosDeLaPantalla } from "./modelo-de-platos-de-la-carta";

/**
 * Los platos de «Carta en línea» en Chromium (DEC-CAT-048): los chips con la sección elegida, la lista con precio, «Sin precio» y «Oculto», ↑/↓ que mandan UN movimiento aunque se toque dos veces
 * (con la posición y el sentido en el formulario), la hoja del plato (foto, «Ocultar» sin confirmación, «Guardar» con la foto y «Mostrar en la carta», «Cancelar» sin enviar), la familia sin hoja,
 * axe, tamaños y sin desborde en 390 y 1280 px.
 */
const S = "7e2a1b3c-4d5e-4f60-8a1b-2c3d4e5f6a7b";
const FOTO = "https://res.cloudinary.com/demo/image/upload/v1700000000/platos/provoleta.jpg";
const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const PLATOS: PlatosDeLaPantalla = {
  secciones: [{ id: S, nombre: "Entradas", cantidad: 3 }],
  sinSeccion: 0,
  elegida: {
    seccionId: S,
    versionDelOrden: 4,
    renglones: [
      { tipo: "FAMILIA", id: "f-1", nombre: "Empanadas" },
      {
        tipo: "PRODUCTO",
        id: "p-1",
        nombre: "Provoleta",
        version: 7,
        precio: "$ 6.800",
        oculto: false,
        foto: { direccion: FOTO, miniatura: PNG },
        fotoVisible: true,
      },
      {
        tipo: "PRODUCTO",
        id: "p-2",
        nombre: "Rabas",
        version: 2,
        precio: null,
        oculto: true,
        foto: null,
        fotoVisible: true,
      },
    ],
  },
};
const armados = armarLosPlatos(PLATOS, { tipo: "SECCION", seccionId: S }, "Portada");
const lista =
  armados.lista ??
  (() => {
    throw new Error("sin lista");
  })();
const ok: AccionDeFormulario = () => Promise.resolve({ error: null });

const dibujar = (
  mover: AccionDeFormulario = ok,
  acciones: Record<string, { guardar: AccionDeFormulario; ocultar: AccionDeFormulario }> = {
    "p-1": { guardar: ok, ocultar: ok },
    "p-2": { guardar: ok, ocultar: ok },
  },
) => (
  <PantallaDeCartaEnLinea
    carta={armarLaCartaEnLinea(
      {
        carta: {
          id: "c-1",
          nombre: "Parador",
          rubro: null,
          lugar: null,
          estado: "EN_LINEA",
          version: 3,
          cara: null,
          colorPropio: null,
          logo: null,
        },
        direccion: "https://carta.ejemplo.test/parador",
        qrSvg: null,
        salen: 2,
        faltan: { sinPrecio: 1, sinSeccion: 0, desactivados: 0, ocultos: 1 },
      },
      { guardar: true, poner: true, sacar: true },
    )}
    accionDeGuardar={ok}
    accionDeEstado={ok}
    partes={armados.partes}
    seccion={
      <ListaDePlatos
        lista={lista}
        textos={armados.hoja}
        accionDeMover={mover}
        accionesDe={acciones}
      />
    }
  />
);
const hoja = () => page.getByRole("dialog");

afterEach(async () => {
  await page.viewport(390, 844);
});

describe("ListaDePlatos", () => {
  it("axe, tamaños y sin desborde en 390 y 1280 px (también con la hoja abierta)", async () => {
    for (const [ancho, alto] of [
      [390, 900],
      [1280, 800],
    ] as const) {
      await page.viewport(ancho, alto);
      const { unmount } = await render(dibujar());
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      legibleYTocable();
      await userEvent.click(page.getByRole("button", { name: /^Provoleta/ }));
      await expect.element(hoja()).toBeVisible();
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      await unmount();
    }
  });

  it("los chips (la sección marcada), «Ver» en otra pestaña, la lista con precio, «Sin precio» y «Oculto», sin la Portada; «Agregar producto» al final", async () => {
    await render(dibujar());
    await expect
      .element(page.getByRole("link", { name: "Entradas 3" }))
      .toHaveAttribute("aria-current", "page");
    await expect
      .element(page.getByRole("link", { name: "Ver" }))
      .toHaveAttribute("target", "_blank");
    for (const t of ["Provoleta", "$ 6.800", "Rabas", "Sin precio", "Oculto", "Empanadas"])
      await expect.element(page.getByText(t, { exact: true })).toBeVisible();
    expect(document.body.textContent).not.toContain("Salen 2 productos");
    await expect
      .element(page.getByRole("link", { name: "Agregar producto" }))
      .toHaveAttribute("href", `/catalogo/secciones/${S}/agregar`);
    await expect.element(page.getByRole("button", { name: "Subir Empanadas" })).toBeDisabled();
    await expect.element(page.getByRole("button", { name: "Bajar Rabas" })).toBeDisabled();
  });

  it("↓ manda UN movimiento con su posición aunque se toque dos veces seguidas", async () => {
    let liberar: () => void = () => undefined;
    const mover = vi.fn(async (_previo: unknown, datos: FormData) => {
      void datos;
      await new Promise<void>((r) => {
        liberar = r;
      });
      return { error: null };
    });
    await render(dibujar(mover));
    const bajar = page.getByRole("button", { name: "Bajar Provoleta" });
    tocar(bajar);
    await expect.element(bajar).toHaveAttribute("aria-disabled", "true");
    tocar(bajar);
    await vi.waitFor(() => expect(mover).toHaveBeenCalledTimes(1));
    liberar();
    const datos = mover.mock.calls[0]?.[1];
    expect(datos?.get("bajar")).toBe("1");
    expect(datos?.get("subir")).toBeNull();
    expect(mover).toHaveBeenCalledTimes(1);
  });

  it("la familia no abre nada; un plato abre su hoja con la foto y sus campos; «Cancelar» cierra sin enviar", async () => {
    const guardar = vi.fn(ok);
    const ocultar = vi.fn(ok);
    await render(dibujar(ok, { "p-1": { guardar, ocultar }, "p-2": { guardar, ocultar } }));
    expect(page.getByRole("button", { name: /^Empanadas/ }).elements()).toHaveLength(0);
    await userEvent.click(page.getByRole("button", { name: /^Provoleta/ }));
    await expect.element(hoja().getByRole("heading", { name: "Provoleta" })).toBeVisible();
    await expect.element(hoja().getByLabelText("Dirección de la imagen")).toHaveValue(FOTO);
    await expect
      .element(hoja().getByRole("checkbox", { name: "Mostrar en la carta" }))
      .toBeChecked();
    await expect.element(hoja().getByRole("button", { name: "Ocultar" })).toBeVisible();
    await userEvent.click(hoja().getByRole("button", { name: "Cancelar" }));
    await expect.element(hoja()).not.toBeInTheDocument();
    expect(guardar).not.toHaveBeenCalled();
    expect(ocultar).not.toHaveBeenCalled();
  });

  it("«Guardar» manda la foto y «Mostrar en la carta» como en la ficha; «Quitar» la vacía (y no manda la casilla)", async () => {
    const guardar = vi.fn(ok);
    await render(dibujar(ok, { "p-1": { guardar, ocultar: ok }, "p-2": { guardar, ocultar: ok } }));
    await userEvent.click(page.getByRole("button", { name: /^Provoleta/ }));
    await userEvent.click(hoja().getByRole("checkbox", { name: "Mostrar en la carta" }));
    await userEvent.click(hoja().getByRole("button", { name: "Guardar" }));
    await vi.waitFor(() => expect(guardar).toHaveBeenCalledTimes(1));
    const datos = guardar.mock.calls[0]?.[1] as FormData;
    expect(datos.get("foto")).toBe(FOTO);
    expect(datos.get("fotoVisible")).toBe("false");
    await expect.element(hoja()).not.toBeInTheDocument();
    await userEvent.click(page.getByRole("button", { name: /^Provoleta/ }));
    await userEvent.click(hoja().getByRole("button", { name: "Quitar" }));
    await userEvent.click(hoja().getByRole("button", { name: "Guardar" }));
    await vi.waitFor(() => expect(guardar).toHaveBeenCalledTimes(2));
    const vacia = guardar.mock.calls[1]?.[1] as FormData;
    expect(vacia.get("foto")).toBe("");
    expect(vacia.get("fotoVisible")).toBeNull();
  });

  it("una dirección que no es de Cloudinary avisa y no deja guardar", async () => {
    await render(dibujar());
    await userEvent.click(page.getByRole("button", { name: /^Provoleta/ }));
    await userEvent.fill(
      hoja().getByLabelText("Dirección de la imagen"),
      "https://ejemplo.test/a.jpg",
    );
    expect(hoja().getByRole("button", { name: "Guardar" }).elements()).toHaveLength(0);
  });

  it("«Ocultar» no pide confirmación: envía y cierra; un plato oculto ofrece «Volver a mostrar»; un error queda en la hoja", async () => {
    const ocultar = vi.fn(ok);
    const falla: AccionDeFormulario = () =>
      Promise.resolve({ error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") });
    await render(
      dibujar(ok, { "p-1": { guardar: ok, ocultar }, "p-2": { guardar: ok, ocultar: falla } }),
    );
    await userEvent.click(page.getByRole("button", { name: /^Provoleta/ }));
    await userEvent.click(hoja().getByRole("button", { name: "Ocultar" }));
    await vi.waitFor(() => expect(ocultar).toHaveBeenCalledTimes(1));
    await expect.element(hoja()).not.toBeInTheDocument();
    await userEvent.click(page.getByRole("button", { name: /^Rabas/ }));
    await userEvent.click(hoja().getByRole("button", { name: "Volver a mostrar" }));
    await expect.element(hoja()).toBeVisible();
    await expect.element(hoja().getByRole("alert")).toBeVisible();
  });
});
