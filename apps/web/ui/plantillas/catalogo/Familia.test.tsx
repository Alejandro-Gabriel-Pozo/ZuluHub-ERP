import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { legibleYTocable } from "../../pruebas/ayudas-de-emision";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { ArmazonDeOperacion } from "../sesion/ArmazonDeOperacion";
import {
  armarLaFichaDeFamilia,
  armarLosCandidatosDeFamilia,
  type FamiliaParaLaPantalla,
} from "./modelo-de-familia";
import { PantallaDeAgregarAFamilia } from "./PantallaDeAgregarAFamilia";
import { PantallaDeLaFamilia } from "./PantallaDeLaFamilia";

/**
 * La ficha de una familia y «Agregar producto» en Chromium (maqueta `familias.html`): los interruptores mandan el ESTADO de las dos casillas, «Quitar» pregunta antes y recién «Sí, quitar» envía
 * (con un solo envío ante el doble toque), «No» vuelve atrás, sin permiso los botones salen apagados y «Agregar producto» no se ofrece, el rechazo del servidor sale debajo con el genérico, y los
 * candidatos mandan el producto tocado (el que falta completar no se elige). Axe en 390 y 1280 px.
 */
const FAMILIA: FamiliaParaLaPantalla = {
  id: "0b0b0b0b-1111-4222-8333-444444444441",
  nombre: "Cafés",
  activa: true,
  version: 4,
  agruparEnCarta: true,
  agruparEnPos: false,
  formaElegida: null,
  mayorPrecioPrimero: false,
  miembros: [
    { productoId: "p-1", nombre: "Cortado", nombreEnLaFamilia: null, activo: true },
    { productoId: "p-2", nombre: "Lágrima", nombreEnLaFamilia: "Chico", activo: false },
  ],
};
const ok: AccionDeFormulario = () => Promise.resolve({ error: null });

const conArmazon = (hijo: React.ReactNode) => (
  <ArmazonDeOperacion titulo="Cafés" marca="Zulú Pan" empresa="Lácteos del Sur">
    {hijo}
  </ArmazonDeOperacion>
);
const ficha = (
  puede = true,
  acciones: {
    interruptores?: AccionDeFormulario;
    quitar?: Record<string, AccionDeFormulario>;
    nombre?: Record<string, AccionDeFormulario>;
  } = {},
) => {
  const armada = armarLaFichaDeFamilia(FAMILIA, puede);
  return conArmazon(
    <PantallaDeLaFamilia
      ficha={armada}
      accionDeInterruptores={acciones.interruptores ?? ok}
      accionesDeQuitar={Object.fromEntries(
        armada.miembros.map((m) => [m.productoId, acciones.quitar?.[m.productoId] ?? ok]),
      )}
      accionesDeNombre={Object.fromEntries(
        armada.miembros.map((m) => [m.productoId, acciones.nombre?.[m.productoId] ?? ok]),
      )}
    />,
  );
};
// El primer «Guardar» de la ficha es el de los interruptores; cada producto trae el suyo (nombre dentro de la familia).
const guardarLosInterruptores = () =>
  page.getByRole("button", { name: "Guardar", exact: true }).first();
const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });

afterEach(async () => {
  await page.viewport(390, 844);
});

describe("PantallaDeLaFamilia", () => {
  it("axe, tamaños y sin desborde en 390 y 1280 px", async () => {
    for (const [ancho, alto] of [
      [390, 900],
      // 900 de alto: con el selector de la forma la ficha es más alta y, a 700, la barra fija tapa el campo del primer producto (axe lo cuenta como objetivo cortado).
      [1280, 900],
    ] as const) {
      await page.viewport(ancho, alto);
      const { unmount } = await render(ficha());
      expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
      legibleYTocable();
      await unmount();
    }
  });

  it("muestra las casillas con su estado, los productos (el desactivado con su marca) y «Agregar producto»", async () => {
    await render(ficha());
    await expect.element(page.getByLabelText("Agrupar en la carta")).toBeChecked();
    await expect.element(page.getByLabelText("Agrupar en el POS")).not.toBeChecked();
    await expect.element(page.getByLabelText("Mayor precio primero")).not.toBeChecked();
    await expect.element(page.getByText("Cortado")).toBeVisible();
    await expect.element(page.getByText("Chico", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Desactivado", { exact: true })).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Agregar producto" }))
      .toHaveAttribute("href", `/catalogo/familias/${FAMILIA.id}/agregar`);
  });

  it("«Nombre» (junto a «Agregar producto») lleva a renombrar la familia; sin permiso sale apagado y sin enlace", async () => {
    const { unmount } = await render(ficha());
    await expect
      .element(page.getByRole("link", { name: "Nombre" }))
      .toHaveAttribute("href", `/catalogo/familias/${FAMILIA.id}/nombre`);
    await unmount();
    await render(ficha(false));
    expect(page.getByRole("link", { name: "Nombre" }).elements()).toHaveLength(0);
    await expect.element(page.getByRole("button", { name: "Nombre" })).toBeDisabled();
  });

  it.each([390, 1280])(
    "a %i px: sin cambios no hay aviso; con un cambio sale junto a «Agregar producto», y se va al volver atrás",
    async (ancho) => {
      await page.viewport(ancho, 900);
      await render(ficha());
      const aviso = () => page.getByText("Hay cambios sin guardar").elements();
      expect(aviso()).toHaveLength(0);
      const casilla = page.getByRole("checkbox").first();
      tocar(casilla);
      await expect.element(page.getByText("Hay cambios sin guardar")).toBeVisible();
      const enlace = page.getByRole("link", { name: "Agregar producto" }).element();
      expect(enlace.getAttribute("data-variante")).toBe("secundaria");
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      tocar(casilla);
      await vi.waitFor(() => expect(aviso()).toHaveLength(0));
    },
  );

  it.each([390, 1280])(
    "a %i px: cambiar solo un nombre avisa a la vista sin tener que bajar; los espacios de más no cuentan y volver atrás lo saca",
    async (ancho) => {
      await page.viewport(ancho, 600);
      await render(ficha());
      const aviso = () => page.getByText("Hay cambios sin guardar").elements();
      const campo = page.getByLabelText("Nombre dentro de la familia").first();
      const guardado = (campo.element() as HTMLInputElement).value;
      await campo.fill(`  ${guardado}  `);
      expect(aviso()).toHaveLength(0);
      await campo.fill("Otro nombre");
      await expect.element(page.getByText("Hay cambios sin guardar")).toBeVisible();
      const cajaDelAviso = page
        .getByText("Hay cambios sin guardar")
        .element()
        .getBoundingClientRect();
      expect(cajaDelAviso.bottom).toBeLessThanOrEqual(window.innerHeight);
      expect(campo.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(cajaDelAviso.top);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
      await campo.fill(guardado);
      await vi.waitFor(() => expect(aviso()).toHaveLength(0));
    },
  );

  it("con un interruptor y un nombre cambiados, deshacer uno solo no saca el aviso; deshacer los dos sí", async () => {
    await render(ficha());
    const aviso = page.getByText("Hay cambios sin guardar");
    const campo = page.getByLabelText("Nombre dentro de la familia").first();
    const guardado = (campo.element() as HTMLInputElement).value;
    const casilla = page.getByRole("checkbox").first();
    tocar(casilla);
    await campo.fill("Otro nombre");
    tocar(casilla);
    await expect.element(aviso).toBeVisible();
    await campo.fill(guardado);
    await vi.waitFor(() => expect(aviso.elements()).toHaveLength(0));
  });

  it("al guardar un nombre, la ficha que vuelve del servidor no tiene aviso", async () => {
    const { rerender } = await render(ficha());
    await page.getByLabelText("Nombre dentro de la familia").first().fill("Otro nombre ");
    await expect.element(page.getByText("Hay cambios sin guardar")).toBeVisible();
    const guardada = {
      ...FAMILIA,
      miembros: FAMILIA.miembros.map((m, i) =>
        i === 0 ? { ...m, nombreEnLaFamilia: "Otro nombre" } : m,
      ),
    };
    const armada = armarLaFichaDeFamilia(guardada, true);
    await rerender(
      conArmazon(
        <PantallaDeLaFamilia
          ficha={armada}
          accionDeInterruptores={ok}
          accionesDeQuitar={Object.fromEntries(armada.miembros.map((m) => [m.productoId, ok]))}
          accionesDeNombre={Object.fromEntries(armada.miembros.map((m) => [m.productoId, ok]))}
        />,
      ),
    );
    await vi.waitFor(() =>
      expect(page.getByText("Hay cambios sin guardar").elements()).toHaveLength(0),
    );
  });

  it("al guardar, la ficha que vuelve del servidor no tiene aviso", async () => {
    const { rerender } = await render(ficha());
    tocar(page.getByRole("checkbox").first());
    await expect.element(page.getByText("Hay cambios sin guardar")).toBeVisible();
    const guardada = { ...FAMILIA, agruparEnCarta: !FAMILIA.agruparEnCarta };
    const armada = armarLaFichaDeFamilia(guardada, true);
    await rerender(
      conArmazon(
        <PantallaDeLaFamilia
          ficha={armada}
          accionDeInterruptores={ok}
          accionesDeQuitar={Object.fromEntries(armada.miembros.map((m) => [m.productoId, ok]))}
          accionesDeNombre={Object.fromEntries(armada.miembros.map((m) => [m.productoId, ok]))}
        />,
      ),
    );
    await vi.waitFor(() =>
      expect(page.getByText("Hay cambios sin guardar").elements()).toHaveLength(0),
    );
  });

  it("«Guardar» manda el estado de las dos casillas (la marcada como on, la desmarcada no viaja)", async () => {
    const pedidos: Record<string, string[]>[] = [];
    const interruptores: AccionDeFormulario = (_previo, datos) => {
      const lectura: Record<string, string[]> = {};
      for (const [k, v] of datos.entries())
        (lectura[k] ??= []).push(typeof v === "string" ? v : "(archivo)");
      pedidos.push(lectura);
      return Promise.resolve({ error: null });
    };
    await render(ficha(true, { interruptores }));
    await page.getByLabelText("Agrupar en el POS").click();
    await page.getByLabelText("Agrupar en la carta").click();
    tocar(guardarLosInterruptores());
    await vi.waitFor(() => expect(pedidos).toHaveLength(1));
    expect(pedidos[0]).toEqual({ agruparEnPos: ["on"] });
  });

  it("sin la vidriera no hay casillas de carta y «Guardar» manda lo guardado (ocultar no borra)", async () => {
    const pedidos: Record<string, string[]>[] = [];
    const interruptores: AccionDeFormulario = (_previo, datos) => {
      const lectura: Record<string, string[]> = {};
      for (const [k, v] of datos.entries())
        (lectura[k] ??= []).push(typeof v === "string" ? v : "(archivo)");
      pedidos.push(lectura);
      return Promise.resolve({ error: null });
    };
    const armada = armarLaFichaDeFamilia({ ...FAMILIA, formaElegida: "TABLA" }, true, {}, false);
    await render(
      conArmazon(
        <PantallaDeLaFamilia
          ficha={armada}
          accionDeInterruptores={interruptores}
          accionesDeQuitar={Object.fromEntries(armada.miembros.map((m) => [m.productoId, ok]))}
          accionesDeNombre={Object.fromEntries(armada.miembros.map((m) => [m.productoId, ok]))}
        />,
      ),
    );
    await expect.element(page.getByLabelText("Agrupar en el POS")).toBeVisible();
    expect(page.getByLabelText("Agrupar en la carta").elements()).toHaveLength(0);
    tocar(guardarLosInterruptores());
    await vi.waitFor(() => expect(pedidos).toHaveLength(1));
    expect(pedidos[0]).toEqual({ agruparEnCarta: ["on"], formaEnLaCarta: ["TABLA"] });
  });

  it("«Mayor precio primero» viaja como on cuando está marcada y no viaja cuando no; sin permiso la casilla se ve apagada", async () => {
    const pedidos: Record<string, string[]>[] = [];
    const interruptores: AccionDeFormulario = (_previo, datos) => {
      const lectura: Record<string, string[]> = {};
      for (const [k, v] of datos.entries())
        (lectura[k] ??= []).push(typeof v === "string" ? v : "(archivo)");
      pedidos.push(lectura);
      return Promise.resolve({ error: null });
    };
    const { unmount } = await render(ficha(true, { interruptores }));
    await page.getByLabelText("Mayor precio primero").click();
    await expect.element(page.getByLabelText("Mayor precio primero")).toBeChecked();
    tocar(guardarLosInterruptores());
    await vi.waitFor(() => expect(pedidos).toHaveLength(1));
    expect(pedidos[0]).toEqual({ agruparEnCarta: ["on"], mayorPrecioPrimero: ["on"] });
    await unmount();
    await render(ficha(false));
    await expect.element(page.getByLabelText("Mayor precio primero")).toBeDisabled();
  });

  it("el selector «Cómo se muestra en la carta» tiene tres opciones sin ninguna marcada; elegir una la manda con «Guardar» y sin elegir no manda nada", async () => {
    const pedidos: Record<string, string[]>[] = [];
    const interruptores: AccionDeFormulario = (_previo, datos) => {
      const lectura: Record<string, string[]> = {};
      for (const [k, v] of datos.entries())
        (lectura[k] ??= []).push(typeof v === "string" ? v : "(archivo)");
      pedidos.push(lectura);
      return Promise.resolve({ error: null });
    };
    await render(ficha(true, { interruptores }));
    expect(page.getByRole("radio").elements()).toHaveLength(3);
    for (const nombre of ["Descripción", "Tabla", "En fila"])
      await expect.element(page.getByRole("radio", { name: nombre })).not.toBeChecked();
    tocar(guardarLosInterruptores());
    await vi.waitFor(() => expect(pedidos).toHaveLength(1));
    expect(pedidos[0]).toEqual({ agruparEnCarta: ["on"] });
    await page.getByRole("radio", { name: "Tabla" }).click();
    await expect.element(page.getByRole("radio", { name: "Tabla" })).toBeChecked();
    tocar(guardarLosInterruptores());
    await vi.waitFor(() => expect(pedidos).toHaveLength(2));
    expect(pedidos[1]).toEqual({ agruparEnCarta: ["on"], formaEnLaCarta: ["TABLA"] });
  });

  it("«Quitar» pregunta antes: «No» vuelve atrás sin enviar y «Sí, quitar» envía una sola vez aun con doble toque", async () => {
    let liberar: () => void = () => undefined;
    const quitar = vi.fn(async () => {
      await new Promise<void>((r) => {
        liberar = r;
      });
      return { error: null };
    });
    await render(ficha(true, { quitar: { "p-1": quitar } }));
    tocar(page.getByRole("button", { name: "Quitar" }).first());
    await expect
      .element(page.getByText("¿Quitar? Sale suelto en la carta y en el POS."))
      .toBeVisible();
    expect(quitar).not.toHaveBeenCalled();

    tocar(boton("No"));
    await expect
      .element(page.getByText("¿Quitar? Sale suelto en la carta y en el POS."))
      .not.toBeInTheDocument();
    expect(quitar).not.toHaveBeenCalled();

    tocar(page.getByRole("button", { name: "Quitar" }).first());
    await expect.element(boton("Sí, quitar")).toBeVisible();
    tocar(boton("Sí, quitar"));
    await expect.element(boton("Sí, quitar")).toHaveAttribute("aria-busy", "true");
    tocar(boton("Sí, quitar"));
    tocar(boton("Sí, quitar"));
    await vi.waitFor(() => expect(quitar).toHaveBeenCalledTimes(1));
    liberar();
    expect(quitar).toHaveBeenCalledTimes(1);
  });

  it("sin permiso «Guardar» y «Quitar» salen apagados, las casillas no se pueden cambiar y «Agregar producto» no se ofrece", async () => {
    await render(ficha(false));
    await expect.element(guardarLosInterruptores()).toBeDisabled();
    await expect.element(page.getByRole("button", { name: "Quitar" }).first()).toBeDisabled();
    await expect.element(page.getByLabelText("Agrupar en la carta")).toBeDisabled();
    expect(page.getByRole("link", { name: "Agregar producto" }).elements()).toHaveLength(0);
  });

  it("el nombre dentro de la familia: el campo trae lo que tiene, manda lo escrito, «Nombre completo» aparece solo con nombre corto y el repetido sale bajo el campo", async () => {
    const pedidos: string[] = [];
    const repetido: AccionDeFormulario = (_previo, datos) => {
      const escrito = datos.get("nombreEnLaFamilia");
      pedidos.push(typeof escrito === "string" ? escrito : "(archivo)");
      return Promise.resolve({
        error: {
          codigo: "CATALOGO_NOMBRE_EN_FAMILIA_REPETIDO",
          clave: "catalogo.familia.nombre_en_la_familia_repetido",
          presentacion: "AVISO",
          campo: "nombreEnLaFamilia",
        },
      });
    };
    await render(ficha(true, { nombre: { "p-1": repetido } }));
    await expect.element(page.getByText("Nombre completo: Lágrima")).toBeVisible();
    expect(page.getByText("Nombre completo: Cortado").elements()).toHaveLength(0);
    const campos = page.getByLabelText("Nombre dentro de la familia");
    expect(campos.elements()).toHaveLength(2);
    await expect.element(campos.nth(1)).toHaveValue("Chico");
    await campos.first().fill("Chico");
    tocar(page.getByRole("button", { name: "Guardar", exact: true }).nth(1));
    await vi.waitFor(() => expect(pedidos).toEqual(["Chico"]));
    await expect
      .element(page.getByText("Ya hay un producto con ese nombre en esta familia"))
      .toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
  });

  it("sin permiso el botón «Guardar» del nombre dentro de la familia sale apagado", async () => {
    await render(ficha(false));
    const guardar = page.getByRole("button", { name: "Guardar", exact: true });
    for (const i of [0, 1, 2]) await expect.element(guardar.nth(i)).toBeDisabled();
  });

  it("el rechazo del servidor sale debajo con el mensaje genérico", async () => {
    const rechazo: AccionDeFormulario = () =>
      Promise.resolve({ error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") });
    await render(ficha(true, { interruptores: rechazo }));
    tocar(guardarLosInterruptores());
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
  });
});

describe("PantallaDeAgregarAFamilia", () => {
  const candidatos = (puede = true) =>
    armarLosCandidatosDeFamilia(
      {
        familia: { id: FAMILIA.id, nombre: FAMILIA.nombre, version: 4 },
        candidatos: [
          { id: "p-3", nombre: "Latte", faltaCompletar: false },
          { id: "p-4", nombre: "Moka", faltaCompletar: true },
        ],
        siguiente: null,
      },
      "",
      puede,
    );

  it("axe, el producto tocado viaja en «agregar», el que falta completar no se elige y «Cancelar» vuelve a la ficha", async () => {
    const pedidos: string[][] = [];
    const accion: AccionDeFormulario = (_previo, datos) => {
      pedidos.push(datos.getAll("agregar").map(String));
      return Promise.resolve({ error: null });
    };
    await render(
      conArmazon(<PantallaDeAgregarAFamilia candidatos={candidatos()} accion={accion} />),
    );
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    await expect.element(page.getByRole("button", { name: /Moka/ })).toBeDisabled();
    await expect
      .element(page.getByRole("link", { name: "Cancelar" }))
      .toHaveAttribute("href", `/catalogo/familias/${FAMILIA.id}`);
    tocar(page.getByRole("button", { name: /Latte/ }));
    await vi.waitFor(() => expect(pedidos).toEqual([["p-3"]]));
  });

  it("sin permiso ningún candidato se puede elegir", async () => {
    await render(
      conArmazon(<PantallaDeAgregarAFamilia candidatos={candidatos(false)} accion={ok} />),
    );
    await expect.element(page.getByRole("button", { name: /Latte/ })).toBeDisabled();
  });
});
