import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  errorDeCodigo,
  type ErrorPublico,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { legibleYTocable } from "../../pruebas/ayudas-de-emision";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { FormularioDeReceta, type ResultadoDeConfirmar } from "./FormularioDeReceta.cliente";
import type { ResultadoDeCrearProducto } from "./NuevoProductoEnLaHoja.cliente";
import {
  armarElFormulario,
  type EntradaDelFormulario,
  type FormularioArmado,
} from "./modelo-de-formulario-de-receta";

/**
 * Crear una receta o guardar una versión nueva, en Chromium (maqueta `receta.html`, `vEditar` y confirmar): el paso de editar y el de confirmar, lo que viaja (producto, rinde, pasos y las líneas con su
 * ingrediente, bruto y merma como texto decimal canónico), agregar y quitar ingredientes, «Guardar» apagado hasta que se puede, la confirmación con costo antes, ahora y diferencia, «Volver a editar»
 * que no pierde nada, el error de confirmar y de guardar, el doble toque (un solo envío), el teclado y axe en 390 y 1280 px.
 */
const P1 = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const HARINA = "2d1b8c3a-4e5f-4a71-8c9d-1e2f3a4b5c6d";
const SAL = "3e2c9d4b-5f60-4b82-9dae-2f3a4b5c6d7e";
const SALSA = "5a4ebf6d-7182-4da4-9fc0-4b5c6d7e8f90";
const GASEOSA = "6b5fc07e-8293-4eb5-80d1-5c6d7e8f90a1";

const NUEVA: EntradaDelFormulario = {
  producto: null,
  productos: [
    { productoId: P1, nombre: "Pizza" },
    { productoId: "1c0a7b2f-3d4e-4f60-9b8c-0d1e2f3a4b5c", nombre: "Flan" },
  ],
  productoElegido: "",
  ingredientes: [
    { productoId: SALSA, nombre: "Salsa", unidadId: "LITRO", claseDeUso: "ELABORADO" },
    { productoId: HARINA, nombre: "Harina", unidadId: "KILOGRAMO", claseDeUso: "MATERIA_PRIMA" },
    { productoId: SAL, nombre: "Sal", unidadId: "GRAMO", claseDeUso: "MATERIA_PRIMA" },
    { productoId: GASEOSA, nombre: "Gaseosa", unidadId: "UNIDAD", claseDeUso: "REVENTA" },
  ],
  rinde: "",
  pasos: null,
  lineas: [],
  version: 0,
};
const EDITAR: EntradaDelFormulario = {
  ...NUEVA,
  producto: { id: P1, nombre: "Pizza muzzarella" },
  productos: [],
  rinde: "10.0000",
  pasos: "Hornear.",
  version: 2,
  lineas: [
    {
      ingredienteId: HARINA,
      nombre: "Harina",
      unidadId: "KILOGRAMO",
      bruto: "2.5000",
      merma: "10.0000",
    },
  ],
};

const ok: AccionDeFormulario = () => Promise.resolve({ error: null });
const sinVista: (datos: FormData) => Promise<ResultadoDeConfirmar> = () =>
  Promise.resolve({ error: null, vista: { netos: { [HARINA]: "2.2500" } } });

const formulario = (
  f: FormularioArmado,
  accion: AccionDeFormulario = ok,
  confirmar: (datos: FormData) => Promise<ResultadoDeConfirmar> = sinVista,
) => <FormularioDeReceta formulario={f} accion={accion} confirmar={confirmar} />;

const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });
const campo = (etiqueta: string) => page.getByLabelText(etiqueta, { exact: true });
/** Abre una hoja con su botón y toca una fila por su nombre (el nombre accesible de la fila es «nombre unidad»). */
const elegirEnLaHoja = async (abrir: string, fila: string) => {
  await userEvent.click(boton(abrir));
  await userEvent.click(page.getByRole("dialog").getByRole("button", { name: fila, exact: true }));
};
const agregarIngrediente = (fila: string) => elegirEnLaHoja("Agregar ingrediente", fila);
const elegirProducto = (nombre: string) => elegirEnLaHoja("Sin elegir", nombre);
const enviado = (mock: ReturnType<typeof vi.fn>, llamada = 0, argumento = 1) =>
  Object.fromEntries((mock.mock.calls[llamada]?.[argumento] as FormData).entries());

afterEach(async () => {
  await page.viewport(390, 844);
});

describe("FormularioDeReceta, el paso de editar", () => {
  it("axe, tamaños y sin desborde en 390 y 1280 px, para una receta nueva y para una que existe", async () => {
    for (const [ancho, alto] of [
      [390, 2000],
      [1280, 1400],
    ] as const) {
      await page.viewport(ancho, alto);
      for (const entrada of [NUEVA, EDITAR]) {
        const { unmount } = await render(formulario(armarElFormulario(entrada)));
        expect(await violacionesDeAccesibilidad()).toEqual([]);
        legibleYTocable();
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
        await unmount();
      }
    }
  });

  it("una receta nueva arranca vacía y con «Guardar» apagado", async () => {
    await render(formulario(armarElFormulario(NUEVA)));
    await expect.element(page.getByRole("group", { name: "Producto" })).toBeVisible();
    await expect.element(boton("Sin elegir")).toBeVisible();
    await expect.element(campo("Rinde")).toHaveValue("");
    await expect.element(boton("Guardar")).toBeDisabled();
  });

  it("al editar no hay selector de producto, y el campo viene cargado", async () => {
    await render(formulario(armarElFormulario(EDITAR)));
    expect(document.body.textContent).not.toContain("Sin elegir · Producto");
    await expect.element(campo("Rinde")).toHaveValue("10");
    await expect.element(campo("Pasos")).toHaveValue("Hornear.");
    await expect.element(campo("Bruto (Kilogramo)")).toHaveValue("2,5");
    await expect.element(campo("Merma (%)")).toHaveValue("10");
    await expect.element(page.getByRole("group", { name: "Harina" })).toBeVisible();
    await expect.element(boton("Guardar")).toBeEnabled();
  });

  it("«Guardar» se enciende recién con producto, rinde, un ingrediente y su bruto; un bruto en cero lo apaga", async () => {
    await render(formulario(armarElFormulario(NUEVA)));
    await elegirProducto("Pizza");
    await userEvent.fill(campo("Rinde"), "10");
    await expect.element(boton("Guardar")).toBeDisabled();
    await agregarIngrediente("Harina Kilogramo");
    await expect.element(boton("Guardar")).toBeDisabled();
    await userEvent.fill(campo("Bruto (Kilogramo)"), "0");
    await expect.element(boton("Guardar")).toBeDisabled();
    await userEvent.fill(campo("Bruto (Kilogramo)"), "1,5");
    await expect.element(boton("Guardar")).toBeEnabled();
    await userEvent.fill(campo("Rinde"), "0");
    await expect.element(boton("Guardar")).toBeDisabled();
  });

  it("un ingrediente agregado deja de ofrecerse en la hoja; quitarlo lo devuelve", async () => {
    await render(formulario(armarElFormulario(NUEVA)));
    await agregarIngrediente("Harina Kilogramo");
    await expect.element(page.getByRole("group", { name: "Harina" })).toBeVisible();
    const filas = async () => {
      await userEvent.click(boton("Agregar ingrediente"));
      const nombres = page
        .getByRole("dialog")
        .getByRole("listitem")
        .elements()
        .map((e) => e.textContent);
      await userEvent.click(page.getByRole("dialog").getByRole("button", { name: "Cancelar" }));
      return nombres;
    };
    expect(await filas()).toEqual(["SalGramo", "SalsaLitro", "GaseosaUnidad"]);
    await userEvent.click(boton("Quitar"));
    expect(page.getByRole("group", { name: "Harina" }).elements()).toHaveLength(0);
    expect(await filas()).toEqual(["HarinaKilogramo", "SalGramo", "SalsaLitro", "GaseosaUnidad"]);
  });
});

describe("FormularioDeReceta, la hoja de elegir", () => {
  const dialogo = () => page.getByRole("dialog");

  it("abre con «Buscar» enfocado, agrupa por clase en el orden Materia prima, Elaborado, Reventa y muestra la unidad fija de cada fila", async () => {
    await render(formulario(armarElFormulario(NUEVA)));
    await userEvent.click(boton("Agregar ingrediente"));
    await expect
      .element(dialogo().getByRole("heading", { name: "Agregar ingrediente" }))
      .toBeVisible();
    await expect.element(dialogo().getByLabelText("Buscar", { exact: true })).toHaveFocus();
    const titulos = dialogo()
      .getByRole("heading", { level: 3 })
      .elements()
      .map((e) => e.textContent);
    expect(titulos).toEqual(["Materia prima", "Elaborado", "Reventa"]);
    const filas = dialogo()
      .getByRole("listitem")
      .elements()
      .map((e) => e.textContent);
    expect(filas).toEqual(["HarinaKilogramo", "SalGramo", "SalsaLitro", "GaseosaUnidad"]);
  });

  it("«Buscar» filtra por lo que el nombre contiene, sin distinguir mayúsculas; sin coincidencias dice «Sin resultados»", async () => {
    await render(formulario(armarElFormulario(NUEVA)));
    await userEvent.click(boton("Agregar ingrediente"));
    await userEvent.fill(dialogo().getByLabelText("Buscar", { exact: true }), "SAL");
    expect(
      dialogo()
        .getByRole("listitem")
        .elements()
        .map((e) => e.textContent),
    ).toEqual(["SalGramo", "SalsaLitro"]);
    expect(dialogo().getByRole("heading", { level: 3 }).elements()).toHaveLength(2);
    await userEvent.fill(dialogo().getByLabelText("Buscar", { exact: true }), "caja");
    await expect.element(dialogo().getByText("Sin resultados")).toBeVisible();
    expect(dialogo().getByRole("listitem").elements()).toHaveLength(0);
  });

  it("elegir una fila agrega la línea, cierra la hoja y deja el foco en su «Bruto»; lo escrito en «Buscar» no queda para la próxima vez", async () => {
    await render(formulario(armarElFormulario(NUEVA)));
    await userEvent.click(boton("Agregar ingrediente"));
    await userEvent.fill(dialogo().getByLabelText("Buscar", { exact: true }), "har");
    await userEvent.click(dialogo().getByRole("button", { name: "Harina Kilogramo", exact: true }));
    expect(page.getByRole("dialog").elements()).toHaveLength(0);
    await expect.element(campo("Bruto (Kilogramo)")).toHaveFocus();
    await userEvent.click(boton("Agregar ingrediente"));
    await expect.element(dialogo().getByLabelText("Buscar", { exact: true })).toHaveValue("");
  });

  it("«Cancelar» y Escape cierran sin agregar nada", async () => {
    await render(formulario(armarElFormulario(NUEVA)));
    await userEvent.click(boton("Agregar ingrediente"));
    await userEvent.click(dialogo().getByRole("button", { name: "Cancelar", exact: true }));
    expect(page.getByRole("dialog").elements()).toHaveLength(0);
    await userEvent.click(boton("Agregar ingrediente"));
    await userEvent.keyboard("{Escape}");
    expect(page.getByRole("dialog").elements()).toHaveLength(0);
    expect(document.querySelectorAll("fieldset")).toHaveLength(0);
  });

  it("el «Producto» de una receta nueva usa la misma hoja: lista plana con «Buscar», sin unidad, y el elegido queda a la vista", async () => {
    await render(formulario(armarElFormulario(NUEVA)));
    await userEvent.click(boton("Sin elegir"));
    await expect.element(dialogo().getByRole("heading", { name: "Producto" })).toBeVisible();
    expect(dialogo().getByRole("heading", { level: 3 }).elements()).toHaveLength(0);
    await userEvent.fill(dialogo().getByLabelText("Buscar", { exact: true }), "fla");
    expect(
      dialogo()
        .getByRole("listitem")
        .elements()
        .map((e) => e.textContent),
    ).toEqual(["Flan"]);
    await userEvent.click(dialogo().getByRole("button", { name: "Flan", exact: true }));
    await expect.element(boton("Flan")).toBeVisible();
    expect(boton("Sin elegir").elements()).toHaveLength(0);
  });

  it("al editar una receta no hay hoja de producto", async () => {
    await render(formulario(armarElFormulario(EDITAR)));
    expect(page.getByRole("group", { name: "Producto" }).elements()).toHaveLength(0);
  });

  it("axe, tamaños y sin desborde con la hoja abierta, en 390 y 1280 px", async () => {
    for (const [ancho, alto] of [
      [390, 800],
      [1280, 800],
    ] as const) {
      await page.viewport(ancho, alto);
      const { unmount } = await render(formulario(armarElFormulario(NUEVA)));
      await userEvent.click(boton("Agregar ingrediente"));
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      legibleYTocable();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
      await unmount();
    }
  });
});

describe("FormularioDeReceta, «Nuevo producto» dentro de la hoja (DEC-PRO-011)", () => {
  const NUEVO = "7c6ad18f-93a4-4fc6-81e2-6d7e8f90a1b2";
  /** Lo que devuelve el servidor: `controlado` y, si la clase lleva stock y no quedó controlada, `sinControlar`. */
  const creado = (controlado: boolean, sinControlar = false): ResultadoDeCrearProducto => ({
    error: null,
    producto: { productoId: NUEVO, yaExistia: false, controlado, sinControlar },
  });
  const conCrear = (crear: (datos: FormData) => Promise<ResultadoDeCrearProducto>) => (
    <FormularioDeReceta
      formulario={armarElFormulario(NUEVA)}
      accion={ok}
      confirmar={sinVista}
      crearProducto={crear}
    />
  );
  /** El mismo formulario cuando la página ya ofrece el producto nuevo (lo que llega con la respuesta de la acción). */
  const conElNuevo = (crear: (datos: FormData) => Promise<ResultadoDeCrearProducto>) => (
    <FormularioDeReceta
      formulario={armarElFormulario({
        ...NUEVA,
        ingredientes: [
          ...NUEVA.ingredientes,
          {
            productoId: NUEVO,
            nombre: "Harina 000",
            unidadId: "UNIDAD",
            claseDeUso: "MATERIA_PRIMA",
          },
        ],
      })}
      accion={ok}
      confirmar={sinVista}
      crearProducto={crear}
    />
  );
  const dialogo = () => page.getByRole("dialog");
  const abrirNuevo = async (escrito = "") => {
    await userEvent.click(boton("Agregar ingrediente"));
    if (escrito !== "")
      await userEvent.fill(dialogo().getByLabelText("Buscar", { exact: true }), escrito);
    await userEvent.click(dialogo().getByRole("button", { name: "Nuevo producto", exact: true }));
  };

  it("sin la acción de alta la hoja no ofrece «Nuevo producto»", async () => {
    await render(formulario(armarElFormulario(NUEVA)));
    await userEvent.click(boton("Agregar ingrediente"));
    expect(dialogo().getByRole("button", { name: "Nuevo producto" }).elements()).toHaveLength(0);
  });

  it("abre el alta con lo escrito en «Buscar» como nombre, «Materia prima» y «Unidad» de partida, y el foco adentro; «Cancelar» vuelve a la lista", async () => {
    await render(conCrear(() => Promise.resolve(creado(true))));
    await abrirNuevo("har");
    await expect.element(dialogo().getByRole("heading", { name: "Nuevo producto" })).toBeVisible();
    await expect
      .element(dialogo().getByLabelText("¿Qué es?", { exact: true }))
      .toHaveValue("MATERIA_PRIMA");
    await expect.element(dialogo().getByLabelText("Nombre", { exact: true })).toHaveValue("har");
    await expect.element(dialogo().getByLabelText("Unidad", { exact: true })).toHaveValue("UNIDAD");
    await expect.element(dialogo().getByLabelText("¿Qué es?", { exact: true })).toHaveFocus();
    const clases = dialogo()
      .getByLabelText("¿Qué es?", { exact: true })
      .getByRole("option")
      .elements()
      .map((e) => e.textContent);
    expect(clases).toEqual(["Materia prima", "Elaborado", "Reventa"]);
    await userEvent.click(dialogo().getByRole("button", { name: "Cancelar", exact: true }));
    await expect
      .element(dialogo().getByRole("heading", { name: "Agregar ingrediente" }))
      .toBeVisible();
    await expect.element(dialogo().getByLabelText("Buscar", { exact: true })).toHaveFocus();
  });

  it("«Guardar» manda clase, unidad, nombre y una clave de creación; cierra la hoja y, cuando la página ofrece el producto, lo agrega con el foco en «Bruto»", async () => {
    const crear = vi.fn(() => Promise.resolve(creado(true)));
    const pantalla = await render(conCrear(crear));
    await abrirNuevo();
    await userEvent.fill(dialogo().getByLabelText("Nombre", { exact: true }), "Harina 000");
    await userEvent.selectOptions(dialogo().getByLabelText("Unidad", { exact: true }), "KILOGRAMO");
    await userEvent.click(dialogo().getByRole("button", { name: "Guardar", exact: true }));
    await vi.waitFor(() => {
      expect(crear).toHaveBeenCalledTimes(1);
    });
    const datos = enviado(crear, 0, 0);
    expect(datos).toMatchObject({
      claseDeUso: "MATERIA_PRIMA",
      unidadBaseId: "KILOGRAMO",
      nombre: "Harina 000",
    });
    expect(datos["claveDeCreacion"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(page.getByRole("dialog").elements()).toHaveLength(0);
    // La respuesta de la acción trae la página con el producto ofrecido: recién ahí entra a la receta.
    expect(document.querySelectorAll("fieldset")).toHaveLength(0);
    await pantalla.rerender(conElNuevo(crear));
    await expect.element(page.getByRole("group", { name: "Harina 000" })).toBeVisible();
    await expect.element(campo("Bruto (Unidad)")).toHaveFocus();
  });

  it("un elaborado entra a la receta aunque no quede «controlado»; una materia prima que no quedó controlando stock NO entra y se avisa", async () => {
    const elaborado = await render(conCrear(() => Promise.resolve(creado(false, false))));
    await abrirNuevo();
    await userEvent.selectOptions(
      dialogo().getByLabelText("¿Qué es?", { exact: true }),
      "ELABORADO",
    );
    await userEvent.fill(dialogo().getByLabelText("Nombre", { exact: true }), "Salsa casera");
    await userEvent.click(dialogo().getByRole("button", { name: "Guardar", exact: true }));
    await elaborado.rerender(conElNuevo(() => Promise.resolve(creado(false))));
    await expect.element(page.getByRole("group", { name: "Harina 000" })).toBeVisible();
    expect(document.body.textContent).not.toContain("Se creó sin controlar el stock");
    await elaborado.unmount();

    await render(conCrear(() => Promise.resolve(creado(false, true))));
    await abrirNuevo();
    await userEvent.fill(dialogo().getByLabelText("Nombre", { exact: true }), "Harina 000");
    await userEvent.click(dialogo().getByRole("button", { name: "Guardar", exact: true }));
    await expect.element(page.getByText("Se creó sin controlar el stock")).toBeVisible();
    expect(document.querySelectorAll("fieldset")).toHaveLength(0);
    expect(page.getByRole("dialog").elements()).toHaveLength(0);
    // El aviso se va al volver a abrir la hoja.
    await userEvent.click(boton("Agregar ingrediente"));
    expect(page.getByText("Se creó sin controlar el stock").elements()).toHaveLength(0);
  });

  it("un rechazo del servidor sale debajo, la hoja sigue abierta con lo escrito y reintentar usa la MISMA clave de creación", async () => {
    const error: ErrorPublico = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");
    const crear = vi
      .fn<(datos: FormData) => Promise<ResultadoDeCrearProducto>>()
      .mockResolvedValueOnce({ error })
      .mockResolvedValueOnce(creado(true));
    await render(conCrear(crear));
    await abrirNuevo("Harina");
    await userEvent.click(dialogo().getByRole("button", { name: "Guardar", exact: true }));
    await expect.element(dialogo().getByText("Esta acción no está permitida")).toBeVisible();
    await expect.element(dialogo().getByLabelText("Nombre", { exact: true })).toHaveValue("Harina");
    await userEvent.click(dialogo().getByRole("button", { name: "Guardar", exact: true }));
    await vi.waitFor(() => {
      expect(crear).toHaveBeenCalledTimes(2);
    });
    const claves = crear.mock.calls.map((l) => l[0].get("claveDeCreacion") as string);
    expect(claves[0]).toBe(claves[1]);
  });

  it("IDEMPOTENCIA: el doble toque en «Guardar» manda un solo pedido", async () => {
    let liberar: () => void = () => undefined;
    const crear = vi.fn(
      () =>
        new Promise<ResultadoDeCrearProducto>((resolver) => {
          liberar = () => {
            resolver(creado(true));
          };
        }),
    );
    await render(conCrear(crear));
    await abrirNuevo("Harina");
    const guardar = dialogo().getByRole("button", { name: "Guardar", exact: true });
    tocar(guardar);
    tocar(guardar);
    await vi.waitFor(() => {
      expect(crear).toHaveBeenCalledTimes(1);
    });
    liberar();
  });

  it("axe, tamaños y sin desborde con «Nuevo producto» abierto, en 390 y 1280 px", async () => {
    for (const [ancho, alto] of [
      [390, 900],
      [1280, 900],
    ] as const) {
      await page.viewport(ancho, alto);
      const { unmount } = await render(conCrear(() => Promise.resolve(creado(true))));
      await abrirNuevo("har");
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      legibleYTocable();
      await unmount();
    }
  });
});

describe("FormularioDeReceta, la confirmación", () => {
  const completar = async () => {
    await elegirProducto("Pizza");
    await userEvent.fill(campo("Rinde"), "10");
    await userEvent.fill(campo("Pasos"), "Hornear.");
    await agregarIngrediente("Harina Kilogramo");
    await userEvent.fill(campo("Bruto (Kilogramo)"), "2,5");
    await userEvent.fill(campo("Merma (%)"), "10");
  };

  it("«Guardar» pide la confirmación al servidor con lo escrito, como texto decimal canónico y sin la unidad", async () => {
    const confirmar = vi.fn(sinVista);
    await render(formulario(armarElFormulario(NUEVA), ok, confirmar));
    await completar();
    await userEvent.click(boton("Guardar"));
    await expect.element(boton("Guardar como versión 1")).toBeVisible();
    expect(confirmar).toHaveBeenCalledTimes(1);
    expect(Object.fromEntries((confirmar.mock.calls[0]?.[0] as FormData).entries())).toEqual({
      producto: P1,
      rinde: "10",
      pasos: "Hornear.",
      receta_l0_ingrediente: HARINA,
      receta_l0_bruto: "2.5",
      receta_l0_merma: "10",
    });
  });

  it("muestra la receta final con el neto y, con costos, antes, ahora y diferencia (a 2 decimales); «Volver a editar» no pierde nada", async () => {
    const confirmar = (): Promise<ResultadoDeConfirmar> =>
      Promise.resolve({
        error: null,
        vista: {
          netos: { [HARINA]: "2.2500" },
          costos: { antes: "1000.000000", ahora: "1234.565000", diferencia: "234.565000" },
        },
      });
    await render(formulario(armarElFormulario(EDITAR), ok, confirmar));
    await userEvent.click(boton("Guardar"));
    await expect.element(boton("Guardar como versión 3")).toBeVisible();
    const cuerpo = document.body.textContent ?? "";
    expect(cuerpo).toContain("Rinde10");
    expect(cuerpo).toContain("Costo antes$ 1.000,00");
    expect(cuerpo).toContain("Costo ahora$ 1.234,57");
    expect(cuerpo).toContain("Diferencia$ 234,57");
    expect(cuerpo).toContain("Bruto 2,5 Kilogramo · Merma 10 % · Neto 2,25 Kilogramo");
    expect(cuerpo).toContain("Hornear.");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.click(boton("Volver a editar"));
    await expect.element(campo("Rinde")).toHaveValue("10");
    await expect.element(campo("Bruto (Kilogramo)")).toHaveValue("2,5");
    await expect.element(campo("Merma (%)")).toHaveValue("10");
  });

  it("sin costos (un operador) la confirmación no muestra ningún importe", async () => {
    await render(formulario(armarElFormulario(EDITAR)));
    await userEvent.click(boton("Guardar"));
    await expect.element(boton("Guardar como versión 3")).toBeVisible();
    expect(document.body.textContent).not.toMatch(/\$|Costo/);
  });

  it("«Guardar como versión N» envía lo mismo que se confirmó, una sola vez aunque se toque dos veces", async () => {
    let liberar: () => void = () => undefined;
    const accion = vi.fn(
      () =>
        new Promise<{ error: null }>((resolver) => {
          liberar = () => {
            resolver({ error: null });
          };
        }),
    );
    await render(formulario(armarElFormulario(NUEVA), accion));
    await completar();
    await userEvent.click(boton("Guardar"));
    const confirmarVersion = boton("Guardar como versión 1");
    await expect.element(confirmarVersion).toBeVisible();
    tocar(confirmarVersion);
    tocar(confirmarVersion);
    await vi.waitFor(() => {
      expect(accion).toHaveBeenCalledTimes(1);
    });
    expect(enviado(accion as unknown as ReturnType<typeof vi.fn>)).toEqual({
      producto: P1,
      rinde: "10",
      pasos: "Hornear.",
      receta_l0_ingrediente: HARINA,
      receta_l0_bruto: "2.5",
      receta_l0_merma: "10",
    });
    liberar();
  });

  it("receta propia por sucursal: con las dos acciones ofrece «Guardar como versión N» y «Guardar como receta propia», y cada una manda a SU acción; el acotado solo ve la propia", async () => {
    const central = vi.fn(ok);
    const propia = vi.fn(ok);
    const dos = await render(
      <FormularioDeReceta
        formulario={armarElFormulario(EDITAR)}
        accion={central}
        accionPropia={propia}
        confirmar={sinVista}
      />,
    );
    await userEvent.click(boton("Guardar"));
    await expect.element(boton("Guardar como versión 3")).toBeVisible();
    await userEvent.click(boton("Guardar como receta propia"));
    await vi.waitFor(() => {
      expect(propia).toHaveBeenCalledTimes(1);
    });
    expect(central).not.toHaveBeenCalled();
    await dos.unmount();
    await render(
      <FormularioDeReceta
        formulario={armarElFormulario(EDITAR)}
        accion={null}
        accionPropia={propia}
        confirmar={sinVista}
      />,
    );
    await userEvent.click(boton("Guardar"));
    await expect.element(boton("Guardar como receta propia")).toBeVisible();
    expect(boton("Guardar como versión 3").elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("un rechazo del servidor al guardar sale como el genérico debajo, sin perder lo escrito", async () => {
    const error: ErrorPublico = errorDeCodigo("RECETA_ACCION_NO_PERMITIDA");
    await render(formulario(armarElFormulario(EDITAR), () => Promise.resolve({ error })));
    await userEvent.click(boton("Guardar"));
    await userEvent.click(boton("Guardar como versión 3"));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await expect.element(boton("Guardar como versión 3")).toBeVisible();
  });

  it("un error al pedir la confirmación sale debajo y se sigue en el paso de editar", async () => {
    const error = errorDeCodigo("RECETA_ACCION_NO_PERMITIDA");
    await render(formulario(armarElFormulario(EDITAR), ok, () => Promise.resolve({ error })));
    await userEvent.click(boton("Guardar"));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await expect.element(campo("Rinde")).toHaveValue("10");
    expect(boton("Guardar como versión 3").elements()).toHaveLength(0);
  });

  it("si el servidor no pudo calcular, igual muestra la receta para confirmar (sin neto ni costos)", async () => {
    await render(
      formulario(armarElFormulario(EDITAR), ok, () =>
        Promise.resolve({ error: null, vista: null }),
      ),
    );
    await userEvent.click(boton("Guardar"));
    await expect.element(boton("Guardar como versión 3")).toBeVisible();
    expect(document.body.textContent).toContain("Bruto 2,5 Kilogramo · Merma 10 %");
    expect(document.body.textContent).not.toContain("Neto");
  });
});
