import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { legibleYTocable } from "../../pruebas/ayudas-de-emision";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { FormularioDeGrupoDeOpciones } from "./FormularioDeGrupoDeOpciones.cliente";
import {
  armarElGrupo,
  armarLaVariante,
  type GrupoArmado,
  type GrupoParaEditarDeLaPantalla,
} from "./modelo-de-opciones";

/**
 * Un grupo de opciones en Chromium (maqueta `productos.html`, función `vGrupo`): los campos de un grupo nuevo y de uno guardado, los dos botones «Incluida» / «Adicional» (apagados al
 * editar), lo que viaja al guardar (nombres, clase, casillas y filas con el recargo como texto decimal canónico), «Agregar opción» sin «Quitar», el rótulo «Nombre» visible solo en la
 * primera fila, el error del nombre asociado a su campo, el doble toque, sin permiso, el teclado y axe, en 390 y 1280 px.
 */
const GUARDADO: GrupoParaEditarDeLaPantalla = {
  id: "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b",
  nombre: "Milanesa",
  versionDeOpciones: 4,
  claveDelCambio: "clave",
  grupo: {
    id: "g1",
    nombre: "Salsas",
    clase: "ADICIONAL",
    esTamano: false,
    esObligatorio: true,
    admiteVarias: true,
    seMuestraEnCarta: false,
    opciones: [
      { id: "o1", nombre: "Mayonesa", recargo: "500.000000" },
      { id: "o2", nombre: "Ketchup", recargo: "0.000000" },
    ],
  },
};
const NUEVO: GrupoParaEditarDeLaPantalla = { ...GUARDADO, grupo: null };
/** Un grupo con la ficha de cada opción (DEC-CAT-021, 022 y 023): con receta, sin receta y desactivada, y sin ficha. */
const CON_FICHAS: GrupoParaEditarDeLaPantalla = {
  ...GUARDADO,
  grupo: {
    id: "g1",
    nombre: "Salsas",
    clase: "ADICIONAL",
    esTamano: false,
    esObligatorio: false,
    admiteVarias: true,
    seMuestraEnCarta: true,
    apareceEnLaGuia: true,
    opciones: [
      {
        id: "o1",
        nombre: "Rosa",
        recargo: "0.000000",
        llevaReceta: true,
        ficha: { descripcion: "Tomate y crema", activa: true, usos: 4, version: 7 },
      },
      {
        id: "o2",
        nombre: "Fileto",
        recargo: "0.000000",
        llevaReceta: false,
        ficha: { descripcion: "Tomate natural", activa: false, usos: 1, version: 3 },
      },
      { id: "o3", nombre: "Blanca", recargo: "0.000000", llevaReceta: false, ficha: null },
    ],
  },
};
const ok: AccionDeFormulario = () => Promise.resolve({ error: null });
const rechazo =
  (error: ErrorPublico): AccionDeFormulario =>
  () =>
    Promise.resolve({ error });
const formulario = (
  grupo: GrupoArmado = armarElGrupo(GUARDADO),
  accion: AccionDeFormulario = ok,
  puedeGuardar = true,
) => <FormularioDeGrupoDeOpciones grupo={grupo} accion={accion} puedeGuardar={puedeGuardar} />;
/** El nombre accesible del primer campo de texto de una fila: el texto de su rótulo, visible o solo para el lector. */
const etiquetaDe = (fila: Element): string => {
  const entrada = fila.querySelector("input[type=text]") as HTMLElement;
  const rotulo = document.querySelector(`label[for="${entrada.id}"]`);
  return (rotulo?.textContent ?? "").replace(/\u00a0/g, "").trim();
};
const guardar = () => page.getByRole("button", { name: "Guardar" });
const enviado = (accion: ReturnType<typeof vi.fn>, llamada = 0) =>
  [...(accion.mock.calls[llamada]?.[1] as FormData).entries()] as [string, string][];

afterEach(async () => {
  await page.viewport(390, 844);
});

describe("FormularioDeGrupoDeOpciones: la variante", () => {
  const VARIANTE: GrupoParaEditarDeLaPantalla = {
    ...GUARDADO,
    grupo: {
      id: "v1",
      nombre: "Tamaño",
      clase: "VARIANTE",
      esTamano: true,
      esObligatorio: true,
      admiteVarias: false,
      seMuestraEnCarta: true,
      opciones: [
        { id: "a", nombre: "Chico", recargo: "0.000000" },
        { id: "b", nombre: "Grande", recargo: "0.000000" },
      ],
    },
  };

  it("sin recargos ni reglas de elección: el nombre, «Es la medida» y las opciones solo con su nombre; axe en 390 y 1280", async () => {
    for (const [ancho, alto] of [
      [390, 1400],
      [1280, 900],
    ] as const) {
      await page.viewport(ancho, alto);
      const { unmount } = await render(formulario(armarLaVariante(VARIANTE)));
      await expect.element(page.getByRole("checkbox", { name: "Es la medida" })).toBeChecked();
      for (const ausente of [
        "Obligatorio",
        "Adicional",
        "Se puede elegir más de una",
        "No figura en la carta",
      ]) {
        expect(page.getByRole("checkbox", { name: ausente }).elements()).toHaveLength(0);
      }
      expect(page.getByLabelText("Recargo", { exact: true }).elements()).toHaveLength(0);
      expect(page.getByLabelText("Nombre", { exact: true }).elements()).toHaveLength(3);
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      await unmount();
    }
  });

  it("una variante nueva: «Agregar variante», «Es la medida» sin marcar; al guardar manda el nombre, la medida y las filas sin recargo", async () => {
    const accion = vi.fn(ok);
    await render(formulario(armarLaVariante({ ...VARIANTE, grupo: null }), accion));
    await expect.element(page.getByRole("checkbox", { name: "Es la medida" })).not.toBeChecked();
    await userEvent.fill(page.getByLabelText("Nombre", { exact: true }).first(), "Tamaño");
    await userEvent.click(page.getByRole("checkbox", { name: "Es la medida" }));
    await userEvent.fill(page.getByLabelText("Nombre", { exact: true }).nth(1), "Chico");
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    expect(Object.fromEntries(enviado(accion))).toEqual({
      nombre: "Tamaño",
      esTamano: "on",
      opcion_n0_nombre: "Chico",
      opcion_n1_nombre: "",
    });
  });

  it("«Un producto admite una sola variante» se asocia al nombre", async () => {
    await render(
      formulario(
        armarLaVariante({ ...VARIANTE, grupo: null }),
        rechazo({
          codigo: "CATALOGO_SEGUNDA_VARIANTE",
          clave: "catalogo.error.una_sola_variante",
          presentacion: "AVISO",
          campo: "nombre",
        }),
      ),
    );
    tocar(guardar());
    await expect.element(page.getByText("Un producto admite una sola variante")).toBeVisible();
    expect(
      page.getByLabelText("Nombre", { exact: true }).first().element().getAttribute("aria-invalid"),
    ).toBe("true");
  });
});

describe("FormularioDeGrupoDeOpciones: la ficha de cada opción (DEC-CAT-021, 022 y 023)", () => {
  const filas = () => [...document.querySelectorAll("ul > li")];

  it("muestra la descripción, el contador, «Lleva receta» o «Sin receta», cuántos platos la usan, «Desactivado» y «Qué consume»; axe en 390 y 1280", async () => {
    for (const [ancho, alto] of [
      [390, 2000],
      [1280, 1400],
    ] as const) {
      await page.viewport(ancho, alto);
      const { unmount } = await render(formulario(armarElGrupo(CON_FICHAS)));
      const [rosa, fileto, blanca] = filas();
      expect(rosa?.textContent).toContain("Lleva receta");
      expect(rosa?.textContent).toContain("Se usa en 4 platos");
      expect(rosa?.textContent).toContain("14 / 120");
      expect(rosa?.textContent).not.toContain("Desactivado");
      expect(fileto?.textContent).toContain("Sin receta");
      expect(fileto?.textContent).toContain("Se usa en 1 plato");
      expect(fileto?.textContent).toContain("Desactivado");
      expect(blanca?.textContent).toContain("Sin receta");
      expect(blanca?.textContent).not.toContain("Se usa en");
      expect(blanca?.textContent).toContain("0 / 120");
      expect(page.getByLabelText("Descripción", { exact: true }).elements()).toHaveLength(3);
      expect(page.getByRole("link", { name: "Qué consume" }).elements()).toHaveLength(3);
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      legibleYTocable();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
      await unmount();
    }
  });

  it("«Aparece en la guía» sale marcada si el grupo aparece, viaja al guardar, y desmarcada no viaja", async () => {
    const accion = vi.fn(ok);
    await render(formulario(armarElGrupo(CON_FICHAS), accion));
    const casilla = page.getByRole("checkbox", { name: "Aparece en la guía" });
    await expect.element(casilla).toBeChecked();
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    expect(Object.fromEntries(enviado(accion))).toMatchObject({ apareceEnLaGuia: "on" });
    await userEvent.click(casilla);
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(2));
    expect(Object.fromEntries(enviado(accion, 1))).not.toHaveProperty("apareceEnLaGuia");
  });

  it("escribir la descripción actualiza el contador y viaja con su fila; la de las filas sin ficha viaja vacía", async () => {
    const accion = vi.fn(ok);
    await render(formulario(armarElGrupo(CON_FICHAS), accion));
    const descripciones = page.getByLabelText("Descripción", { exact: true });
    await userEvent.fill(descripciones.nth(2), "Crema y ajo");
    expect(filas()[2]?.textContent).toContain("11 / 120");
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    expect(Object.fromEntries(enviado(accion))).toMatchObject({
      opcion_e0_descripcion: "Tomate y crema",
      opcion_e1_descripcion: "Tomate natural",
      opcion_e2_descripcion: "Crema y ajo",
    });
  });

  it("«Desactivar» y «Activar» cambian el estado de la ficha en la pantalla y viajan al guardar en un campo oculto por fila; la versión de la ficha no viaja; una opción sin ficha no manda estado", async () => {
    const accion = vi.fn(ok);
    await render(formulario(armarElGrupo(CON_FICHAS), accion));
    await userEvent.click(page.getByRole("button", { name: "Desactivar" }));
    await userEvent.click(page.getByRole("button", { name: "Activar" }).nth(1));
    expect(filas()[0]?.textContent).toContain("Desactivado");
    expect(filas()[1]?.textContent).not.toContain("Desactivado");
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    // El estado de cada ficha viaja en un campo oculto de nombre fijo, uno por fila con ficha («e0:off»); la versión que se vio NO viaja: la liga la página. Una opción sin ficha no manda nada.
    expect(enviado(accion).filter(([k]) => k === "fichaActiva")).toEqual([
      ["fichaActiva", "e0:off"],
      ["fichaActiva", "e1:on"],
    ]);
    expect(enviado(accion).some(([k]) => /fichaVersion/.test(k))).toBe(false);
  });

  it("una fila nueva no muestra receta ni ficha ni «Qué consume»: solo la descripción", async () => {
    await render(formulario(armarElGrupo(NUEVO)));
    for (const fila of filas()) {
      expect(fila.textContent).not.toMatch(/receta|Se usa en|Desactivado/);
    }
    expect(page.getByRole("link", { name: "Qué consume" }).elements()).toHaveLength(0);
    expect(page.getByLabelText("Descripción", { exact: true }).elements()).toHaveLength(2);
  });

  it("el error de una descripción se asocia a su campo y no se repite debajo", async () => {
    await render(
      formulario(
        armarElGrupo(CON_FICHAS),
        rechazo({
          codigo: "CATALOGO_DESCRIPCION_LARGA",
          clave: "catalogo.error.descripcion_larga",
          presentacion: "AVISO",
          campo: "descripcion_e1",
        }),
      ),
    );
    tocar(guardar());
    const texto = "La descripción admite hasta 120 caracteres";
    await expect.element(page.getByText(texto)).toBeVisible();
    expect(
      document.body.textContent?.match(/La descripción admite hasta 120 caracteres/g),
    ).toHaveLength(1);
    const entrada = page.getByLabelText("Descripción", { exact: true }).nth(1).element();
    expect(entrada.getAttribute("aria-invalid")).toBe("true");
    expect(document.querySelectorAll("[aria-invalid=true]")).toHaveLength(1);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("«Otra persona cambió las opciones» sale debajo con el patrón común y ningún campo queda inválido", async () => {
    await render(
      formulario(
        armarElGrupo(CON_FICHAS),
        rechazo({
          codigo: "CATALOGO_OPCIONES_DESACTUALIZADAS",
          clave: "catalogo.error.otra_persona_cambio_las_opciones",
          presentacion: "AVISO",
        }),
      ),
    );
    tocar(guardar());
    await expect
      .element(page.getByText("Otra persona cambió las opciones. Volvé a abrir el grupo."))
      .toBeVisible();
    expect(document.querySelector("[aria-invalid=true]")).toBeNull();
  });

  it("sin permiso, «Desactivar» y «Qué consume» salen apagados (se ven, no se esconden) y «Guardar» no envía", async () => {
    const accion = vi.fn(ok);
    await render(formulario(armarElGrupo(CON_FICHAS), accion, false));
    await expect.element(page.getByRole("button", { name: "Desactivar" })).toBeDisabled();
    await expect.element(page.getByRole("button", { name: "Activar" })).toBeDisabled();
    expect(page.getByRole("button", { name: "Qué consume" }).elements()).toHaveLength(3);
    expect(page.getByRole("link", { name: "Qué consume" }).elements()).toHaveLength(0);
    tocar(guardar());
    expect(accion).not.toHaveBeenCalled();
  });

  it("la variante no ofrece la guía ni descripciones ni «Qué consume»: la casilla sale apagada y desmarcada", async () => {
    const variante = armarLaVariante({
      ...CON_FICHAS,
      grupo: {
        id: "v1",
        nombre: "Tamaño",
        clase: "VARIANTE",
        esTamano: true,
        esObligatorio: true,
        admiteVarias: false,
        seMuestraEnCarta: true,
        apareceEnLaGuia: true,
        opciones: [{ id: "a", nombre: "Chico", recargo: "0.000000", llevaReceta: true }],
      },
    });
    await render(formulario(variante));
    const casilla = page.getByRole("checkbox", { name: "Aparece en la guía" });
    await expect.element(casilla).toBeDisabled();
    await expect.element(casilla).not.toBeChecked();
    expect(page.getByLabelText("Descripción", { exact: true }).elements()).toHaveLength(0);
    expect(page.getByRole("link", { name: "Qué consume" }).elements()).toHaveLength(0);
    expect(document.body.textContent).not.toMatch(/receta/);
  });
});

describe("FormularioDeGrupoDeOpciones", () => {
  it("axe, tamaños y sin desborde en 390 y 1280 px, con un grupo guardado y con uno nuevo", async () => {
    for (const [ancho, alto] of [
      [390, 1600],
      [1280, 1000],
    ] as const) {
      await page.viewport(ancho, alto);
      for (const g of [GUARDADO, NUEVO]) {
        const { unmount } = await render(formulario(armarElGrupo(g)));
        expect(await violacionesDeAccesibilidad()).toEqual([]);
        legibleYTocable();
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
        await unmount();
      }
    }
  });

  it("un grupo guardado: el nombre, «Incluida / Adicional» con su valor y apagado, las reglas marcadas y una fila por opción", async () => {
    await render(formulario());
    await expect
      .element(page.getByLabelText("Nombre", { exact: true }).first())
      .toHaveValue("Salsas");
    const adicional = page.getByRole("radio", { name: "Adicional" });
    await expect.element(adicional).toBeChecked();
    await expect.element(adicional).toBeDisabled();
    await expect.element(page.getByRole("radio", { name: "Incluida" })).toBeDisabled();
    expect(page.getByRole("checkbox", { name: "Adicional" }).elements()).toHaveLength(0);
    await expect.element(page.getByRole("checkbox", { name: "Obligatorio" })).toBeChecked();
    await expect
      .element(page.getByRole("checkbox", { name: "Se puede elegir más de una" }))
      .toBeChecked();
    await expect
      .element(page.getByRole("checkbox", { name: "No figura en la carta" }))
      .toBeChecked();
    const nombres = page.getByLabelText("Nombre", { exact: true });
    expect(nombres.elements().map((e) => (e as HTMLInputElement).value)).toEqual([
      "Salsas",
      "Mayonesa",
      "Ketchup",
    ]);
    const recargos = page.getByLabelText("Recargo", { exact: true });
    expect(recargos.elements().map((e) => (e as HTMLInputElement).value)).toEqual([
      "500,00",
      "0,00",
    ]);
  });

  it("un grupo nuevo (maqueta): nace en «Incluida» (sin apagar), obligatorio, con dos filas vacías y sin «Quitar»", async () => {
    await render(formulario(armarElGrupo(NUEVO)));
    const incluida = page.getByRole("radio", { name: "Incluida" });
    await expect.element(incluida).toBeChecked();
    await expect.element(incluida).toBeEnabled();
    await expect.element(page.getByRole("radio", { name: "Adicional" })).not.toBeChecked();
    await expect.element(page.getByRole("checkbox", { name: "Obligatorio" })).toBeChecked();
    await expect
      .element(page.getByRole("checkbox", { name: "Se puede elegir más de una" }))
      .not.toBeChecked();
    await expect
      .element(page.getByRole("checkbox", { name: "No figura en la carta" }))
      .not.toBeChecked();
    expect(page.getByLabelText("Nombre", { exact: true }).elements()).toHaveLength(3);
    expect(page.getByRole("button", { name: "Quitar" }).elements()).toHaveLength(0);
  });

  it("los botones «Incluida» y «Adicional» van lado a lado y sin rótulo de grupo", async () => {
    await render(formulario(armarElGrupo(NUEVO)));
    const a = page.getByText("Incluida").element().getBoundingClientRect();
    const b = page.getByText("Adicional").element().getBoundingClientRect();
    expect(Math.abs(a.top - b.top)).toBeLessThan(1);
    expect(b.left).toBeGreaterThan(a.right - 1);
    expect(document.querySelector("fieldset, legend, [role=radiogroup]")).toBeNull();
  });

  it("el rótulo «Nombre» de las opciones se ve solo sobre la primera fila; en las demás queda para el lector y el alto de la fila no cambia", async () => {
    await render(formulario(armarElGrupo(NUEVO)));
    const filas = [...document.querySelectorAll("ul > li")];
    expect(filas).toHaveLength(2);
    const visible = (fila: Element) => {
      const etiqueta = fila.querySelector("label") as HTMLElement;
      const texto = [...etiqueta.querySelectorAll("span")].find((x) => x.textContent === "Nombre");
      return texto === undefined ? 0 : texto.getBoundingClientRect().width;
    };
    // La primera lo muestra (ancho real) y la segunda lo tiene recortado a un punto, pero con el mismo nombre accesible.
    expect(etiquetaDe(filas[0] as Element)).toBe("Nombre");
    expect(etiquetaDe(filas[1] as Element)).toBe("Nombre");
    expect(visible(filas[1] as Element)).toBeLessThanOrEqual(1);
    // Las dos columnas de cada fila quedan alineadas por abajo (la maqueta alinea con `align-items: end`).
    const abajo = (fila: Element, columna: number) =>
      (fila.children[columna] as HTMLElement).getBoundingClientRect().bottom;
    for (const fila of filas) expect(Math.abs(abajo(fila, 0) - abajo(fila, 1))).toBeLessThan(1);
  });

  it("al guardar manda los nombres, la clase, las casillas marcadas y cada fila por su clave, con el recargo como texto decimal canónico", async () => {
    const accion = vi.fn(ok);
    await render(formulario(armarElGrupo(GUARDADO), accion));
    await userEvent.fill(page.getByLabelText("Nombre", { exact: true }).first(), "Salsas caseras");
    await userEvent.click(page.getByRole("checkbox", { name: "Obligatorio" }));
    await userEvent.fill(page.getByLabelText("Recargo", { exact: true }).first(), "1234,5");
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    // Un solo `clase` (el valor de lo apagado viaja en un campo oculto, no dos veces) y la clase guardada: apagado no se cambia.
    expect(enviado(accion).filter(([k]) => k === "clase")).toEqual([["clase", "ADICIONAL"]]);
    expect(Object.fromEntries(enviado(accion))).toEqual({
      nombre: "Salsas caseras",
      clase: "ADICIONAL",
      admiteVarias: "on",
      fueraDeLaCarta: "on",
      opcion_e0_nombre: "Mayonesa",
      opcion_e0_recargo: "1234.50",
      opcion_e0_descripcion: "",
      opcion_e1_nombre: "Ketchup",
      opcion_e1_recargo: "0.00",
      opcion_e1_descripcion: "",
    });
  });

  it("sin carta la casilla no se dibuja y guardar manda lo que estaba guardado (no lo borra)", async () => {
    const accion = vi.fn(ok);
    const guardado = { ...GUARDADO.grupo, apareceEnLaGuia: true } as const;
    const grupo = armarElGrupo({ ...GUARDADO, grupo: guardado as never }, {}, false, false);
    await render(formulario(grupo, accion));
    expect(
      page.getByRole("checkbox", { name: grupo.fueraDeLaCarta.etiqueta }).elements(),
    ).toHaveLength(0);
    expect(
      page.getByRole("checkbox", { name: grupo.apareceEnLaGuia.etiqueta }).elements(),
    ).toHaveLength(0);
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    expect(Object.fromEntries(enviado(accion))).toMatchObject({
      fueraDeLaCarta: "on",
      apareceEnLaGuia: "on",
    });
  });

  it("«Agregar opción» suma una fila nueva con su clave; las demás conservan lo escrito; y sin «Quitar», una fila con el nombre vaciado viaja vacía (el servidor no la guarda)", async () => {
    const accion = vi.fn(ok);
    await render(formulario(armarElGrupo(GUARDADO), accion));
    await userEvent.click(page.getByRole("button", { name: "Agregar opción" }));
    await userEvent.click(page.getByRole("button", { name: "Agregar opción" }));
    const nombres = page.getByLabelText("Nombre", { exact: true });
    expect(nombres.elements()).toHaveLength(5);
    await userEvent.fill(nombres.nth(3), "Alioli");
    await userEvent.fill(nombres.nth(4), "Barbacoa");
    await userEvent.fill(nombres.nth(1), "");
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    expect(Object.fromEntries(enviado(accion))).toMatchObject({
      opcion_e0_nombre: "",
      opcion_e1_nombre: "Ketchup",
      opcion_n0_nombre: "Alioli",
      opcion_n0_recargo: "0.00",
      opcion_n1_nombre: "Barbacoa",
      opcion_n1_recargo: "0.00",
    });
  });

  it("las filas nuevas no repiten clave: un grupo nuevo arranca con n0 y n1 y la siguiente es n2", async () => {
    const accion = vi.fn(ok);
    await render(formulario(armarElGrupo(NUEVO), accion));
    await userEvent.click(page.getByRole("button", { name: "Agregar opción" }));
    const nombres = page.getByLabelText("Nombre", { exact: true });
    await userEvent.fill(nombres.nth(1), "Uno");
    await userEvent.fill(nombres.nth(2), "Dos");
    await userEvent.fill(nombres.nth(3), "Tres");
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const claves = enviado(accion)
      .map(([k]) => k)
      .filter((k) => k.endsWith("_nombre") && k !== "nombre");
    expect(claves).toEqual(["opcion_n0_nombre", "opcion_n1_nombre", "opcion_n2_nombre"]);
  });

  it("un grupo nuevo manda «Incluida» por defecto y «Adicional» si se elige; con el teclado también", async () => {
    const accion = vi.fn(ok);
    await render(formulario(armarElGrupo(NUEVO), accion));
    await userEvent.fill(page.getByLabelText("Nombre", { exact: true }).first(), "Extras");
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    expect(Object.fromEntries(enviado(accion))).toMatchObject({
      nombre: "Extras",
      clase: "INCLUIDA",
    });
    await userEvent.click(page.getByRole("radio", { name: "Adicional" }));
    await expect.element(page.getByRole("radio", { name: "Adicional" })).toBeChecked();
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(2));
    expect(Object.fromEntries(enviado(accion, 1))).toMatchObject({ clase: "ADICIONAL" });
  });

  it("el segundo toque no manda un segundo envío", async () => {
    let liberar: () => void = () => undefined;
    const accion = vi.fn(async (_previo: unknown, datos: FormData) => {
      void datos;
      await new Promise<void>((r) => {
        liberar = r;
      });
      return { error: null };
    });
    await render(formulario(armarElGrupo(GUARDADO), accion));
    tocar(guardar());
    await expect.element(guardar()).toHaveAttribute("aria-busy", "true");
    tocar(guardar());
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    liberar();
    await expect.element(guardar()).not.toHaveAttribute("aria-busy", "true");
    expect(accion).toHaveBeenCalledTimes(1);
  });

  it("«Falta el nombre» del grupo se asocia a su campo y no se repite debajo", async () => {
    await render(
      formulario(
        armarElGrupo(GUARDADO),
        rechazo({
          codigo: "CATALOGO_FALTA_EL_NOMBRE",
          clave: "catalogo.error.falta_el_nombre",
          presentacion: "AVISO",
          campo: "nombre",
        }),
      ),
    );
    tocar(guardar());
    await expect.element(page.getByText("Falta el nombre")).toBeVisible();
    expect(document.body.textContent?.match(/Falta el nombre/g)).toHaveLength(1);
    const entrada = page.getByLabelText("Nombre", { exact: true }).first().element();
    expect(entrada.getAttribute("aria-invalid")).toBe("true");
    expect(
      document.getElementById(entrada.getAttribute("aria-describedby") ?? "")?.textContent,
    ).toContain("Falta el nombre");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("«Una opción incluida no lleva recargo» y el genérico salen debajo con el patrón común; ningún campo queda inválido", async () => {
    for (const [codigo, clave, texto] of [
      [
        "CATALOGO_INCLUIDA_CON_RECARGO",
        "catalogo.error.incluida_con_recargo",
        "Una opción incluida no lleva recargo",
      ],
      [
        "CATALOGO_ACCION_NO_PERMITIDA",
        "catalogo.error.accion_no_permitida",
        "Esta acción no está permitida",
      ],
    ] as const) {
      const { unmount } = await render(
        formulario(
          armarElGrupo(GUARDADO),
          rechazo({ codigo, clave, presentacion: "AVISO", campo: "recargo" }),
        ),
      );
      tocar(guardar());
      await expect.element(page.getByText(texto)).toBeVisible();
      expect(document.querySelector("[aria-invalid=true]")).toBeNull();
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      await unmount();
    }
  });

  it("el motivo del guard sale debajo como «por qué no puedo»", async () => {
    await render(
      formulario(
        armarElGrupo(GUARDADO),
        rechazo({
          codigo: "SIN_PERMISO",
          clave: "motivo.sin_permiso",
          presentacion: "POR_QUE_NO_PUEDO",
        }),
      ),
    );
    tocar(guardar());
    await expect.element(page.getByText("No tenés permiso para hacer esto.")).toBeVisible();
  });

  it("sin permiso, «Guardar» sale apagado y no envía", async () => {
    const accion = vi.fn(ok);
    await render(formulario(armarElGrupo(GUARDADO), accion, false));
    await expect.element(guardar()).toBeDisabled();
    tocar(guardar());
    expect(accion).not.toHaveBeenCalled();
  });

  it("las casillas se marcan tocándolas o tocando su texto, y la fila alcanza el objetivo mínimo de 48 px de alto", async () => {
    await render(formulario(armarElGrupo(NUEVO)));
    const casilla = page.getByRole("checkbox", { name: "Se puede elegir más de una" });
    await expect.element(casilla).not.toBeChecked();
    await userEvent.click(page.getByText("Se puede elegir más de una"));
    await expect.element(casilla).toBeChecked();
    await userEvent.click(casilla);
    await expect.element(casilla).not.toBeChecked();
    expect(
      page.getByText("Se puede elegir más de una").element().parentElement?.getBoundingClientRect()
        .height,
    ).toBeGreaterThanOrEqual(48);
  });

  it("el teclado recorre el nombre, los botones de opción (una parada), las casillas, las filas (nombre, recargo y descripción) y llega a «Guardar»", async () => {
    await render(formulario(armarElGrupo(NUEVO)));
    await userEvent.click(page.getByLabelText("Nombre", { exact: true }).first());
    const orden: string[] = [];
    for (let i = 0; i < 13; i += 1) {
      await userEvent.tab();
      const activo = document.activeElement;
      orden.push(
        activo instanceof HTMLInputElement &&
          (activo.type === "checkbox" || activo.type === "radio")
          ? activo.type
          : (activo?.textContent ?? activo?.tagName ?? ""),
      );
    }
    expect(orden.at(-1)).toBe("Guardar");
    expect(orden.filter((x) => x === "radio")).toHaveLength(1);
    expect(orden.filter((x) => x === "checkbox")).toHaveLength(4);
    // El botón de opción enfocado muestra el anillo de foco y se cambia con las flechas.
    await userEvent.click(page.getByLabelText("Nombre", { exact: true }).first());
    await userEvent.tab();
    const opcion = document.activeElement as HTMLInputElement;
    expect(opcion.type).toBe("radio");
    expect(getComputedStyle(opcion.nextElementSibling as Element).outlineStyle).toBe("solid");
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(page.getByRole("radio", { name: "Adicional" })).toBeChecked();
    // La casilla enfocada muestra el anillo de foco y se marca con la barra espaciadora.
    await userEvent.tab();
    const casilla = document.activeElement as HTMLInputElement;
    expect(casilla.type).toBe("checkbox");
    expect(getComputedStyle(casilla).outlineStyle).toBe("solid");
    const antes = casilla.checked;
    await userEvent.keyboard(" ");
    expect(casilla.checked).toBe(!antes);
  });
});
