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
import {
  FormularioDeFichaDeProducto,
  type PropsDeFormularioDeFichaDeProducto,
} from "./FormularioDeFichaDeProducto.cliente";
import {
  armarLaFicha,
  type FichaArmada,
  type FichaDeLaPantalla,
} from "./modelo-de-ficha-de-producto";

/**
 * La ficha de datos de un producto en Chromium (maqueta `productos.html`, solapa «Datos»): los campos y su orden, lo que viaja al guardar, el desplegable apagado que no se manda,
 * el error asociado al campo (o debajo, si no apunta a uno), el doble toque, sin permiso, el teclado y axe, tamaños y sin desborde en 390 y 1280 px.
 */
const SECCION = "5c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f";
const FICHA: FichaDeLaPantalla = {
  id: "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b",
  version: 4,
  nombre: "Milanesa",
  claseDeUso: "VENDIBLE",
  unidadBaseId: "UNIDAD",
  seVende: true,
  admiteAlicuota: true,
  admiteControlDeStock: false,
  admiteStockPropio: false,
  nombreDeCocina: "MILA",
  codigo: "MIL-1",
  codigoDeBarras: "12345678",
  alicuota: "10.5",
  seccion: { id: SECCION, nombre: "Minutas", activa: true },
  alicuotas: ["21", "10.5", "27", "5", "2.5", "0"],
  secciones: [
    { id: SECCION, nombre: "Minutas" },
    { id: "otra", nombre: "Bebidas" },
  ],
  foto: null,
  fotoVisible: true,
};
const ok: AccionDeFormulario = () => Promise.resolve({ error: null });

afterEach(async () => {
  await page.viewport(390, 844);
});

const formulario = (
  ficha: FichaArmada = armarLaFicha(FICHA),
  accion: AccionDeFormulario = ok,
  puedeGuardar = true,
  controlDeStock: PropsDeFormularioDeFichaDeProducto["controlDeStock"] = null,
  controlDeLote: PropsDeFormularioDeFichaDeProducto["controlDeLote"] = null,
) => (
  <FormularioDeFichaDeProducto
    ficha={ficha}
    accion={accion}
    puedeGuardar={puedeGuardar}
    controlDeStock={controlDeStock}
    controlDeLote={controlDeLote}
  />
);
const INSUMO: FichaDeLaPantalla = {
  ...FICHA,
  claseDeUso: "INSUMO",
  seVende: false,
  admiteAlicuota: true,
  admiteControlDeStock: true,
};
const casilla = () => page.getByRole("checkbox", { name: "Se controla el stock" });
const rechazo =
  (error: ErrorPublico): AccionDeFormulario =>
  () =>
    Promise.resolve({ error });
const campo = (etiqueta: string) => page.getByLabelText(etiqueta, { exact: true });
const guardar = () => page.getByRole("button", { name: "Guardar" });
const confirmar = () => page.getByRole("button", { name: "Confirmar" });
const cancelar = () => page.getByRole("button", { name: "Cancelar" });
const dialogo = () => page.getByRole("dialog", { name: "Se controla el stock" });
const ACTIVAR =
  "Cada venta descuenta stock y avisa si va a quedar en negativo. Si se vende sin receta vigente, aparece “falta receta”.";
const APAGAR = "Las ventas no descuentan nada y no hay conteo ni alertas de faltante.";

describe("FormularioDeFichaDeProducto", () => {
  it("axe, tamaños y sin desborde en 390 y 1280 px", async () => {
    for (const [ancho, alto] of [
      [390, 1600],
      [1280, 1100],
    ] as const) {
      await page.viewport(ancho, alto);
      const { unmount } = await render(formulario());
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      legibleYTocable();
      await unmount();
    }
  });

  it("trae los datos guardados; la clase y la unidad se ven pero no son campos", async () => {
    await render(formulario(armarLaFicha({ ...FICHA, unidadBaseId: "KILOGRAMO" })));
    await expect.element(campo("Nombre")).toHaveValue("Milanesa");
    await expect.element(campo("Nombre de cocina")).toHaveValue("MILA");
    await expect.element(campo("Código interno")).toHaveValue("MIL-1");
    await expect.element(campo("Código de barras")).toHaveValue("12345678");
    await expect.element(campo("Alícuota de IVA")).toHaveValue("10.5");
    await expect.element(campo("Sección de la carta")).toHaveValue(SECCION);
    await expect.element(page.getByText("Producto vendible")).toBeVisible();
    await expect.element(page.getByText("Kilogramo")).toBeVisible();
    expect(document.querySelector("[name=clase], [name=unidad]")).toBeNull();
  });

  it("la alícuota ofrece «Sin elegir» y las seis, sin «Exento» ni «No gravado»", async () => {
    await render(formulario());
    const opciones = campo("Alícuota de IVA").elements()[0]?.querySelectorAll("option");
    expect([...(opciones ?? [])].map((o) => o.textContent)).toEqual([
      "Sin elegir",
      "21 %",
      "10,5 %",
      "27 %",
      "5 %",
      "2,5 %",
      "0 %",
    ]);
  });

  it("el teclado recorre los campos en el orden de la maqueta y llega a «Guardar»", async () => {
    await render(formulario());
    await userEvent.click(campo("Nombre"));
    const recorrido: string[] = [];
    for (let i = 0; i < 9; i++) {
      await userEvent.tab();
      recorrido.push(
        document.activeElement?.getAttribute("name") ?? document.activeElement?.textContent ?? "?",
      );
    }
    expect(recorrido).toEqual([
      "nombreDeCocina",
      "codigo",
      "codigoDeBarras",
      "¿La unidad está mal?",
      "alicuota",
      "seccionDeCartaId",
      "Secciones",
      "foto",
      "Guardar",
    ]);
  });

  it("la unidad mal cargada: los pasos están plegados bajo la unidad y se abren al tocar", async () => {
    await render(formulario());
    const pasos = page.getByText("No se cambia. Dejá su existencia en cero", { exact: false });
    await expect.element(pasos).not.toBeVisible();
    await userEvent.click(page.getByText("¿La unidad está mal?"));
    await expect.element(pasos).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("«Secciones» es un enlace a la lista de secciones, junto al campo de la sección (maqueta `productos-secciones.html`), que no envía nada", async () => {
    const accion = vi.fn(ok);
    await render(formulario(armarLaFicha(FICHA), accion));
    const enlace = page.getByRole("link", { name: "Secciones" });
    await expect.element(enlace).toHaveAttribute("href", "/catalogo/secciones");
    const campoDeLaSeccion = campo("Sección de la carta").element();
    expect(
      campoDeLaSeccion.compareDocumentPosition(enlace.element()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(accion).not.toHaveBeenCalled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("al guardar manda los siete campos por su nombre, con lo editado", async () => {
    const accion = vi.fn(ok);
    await render(formulario(armarLaFicha(FICHA), accion));
    await userEvent.fill(campo("Nombre"), "Milanesa napolitana");
    await userEvent.fill(campo("Código de barras"), "87654321");
    await userEvent.selectOptions(campo("Alícuota de IVA"), "21");
    await userEvent.selectOptions(campo("Sección de la carta"), "otra");
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect(Object.fromEntries(datos.entries())).toEqual({
      nombre: "Milanesa napolitana",
      nombreDeCocina: "MILA",
      codigo: "MIL-1",
      codigoDeBarras: "87654321",
      alicuota: "21",
      seccionDeCartaId: "otra",
      foto: "",
    });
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
    await render(formulario(armarLaFicha(FICHA), accion));
    tocar(guardar());
    await expect.element(guardar()).toHaveAttribute("aria-busy", "true");
    tocar(guardar());
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    liberar();
    await expect.element(guardar()).not.toHaveAttribute("aria-busy", "true");
    expect(accion).toHaveBeenCalledTimes(1);
  });

  it("un producto que no se vende no ofrece nombre de cocina, alícuota ni sección", async () => {
    await render(
      formulario(
        armarLaFicha({
          ...FICHA,
          claseDeUso: "ELABORADO",
          seVende: false,
          admiteAlicuota: false,
          nombreDeCocina: null,
          alicuota: null,
          seccion: null,
        }),
      ),
    );
    await expect.element(campo("Nombre")).toBeVisible();
    await expect.element(campo("Código de barras")).toBeVisible();
    expect(document.querySelector("[name=nombreDeCocina], [name=alicuota], select")).toBeNull();
    expect(document.querySelector('a[href="/catalogo/secciones"]')).toBeNull();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("una materia prima ofrece la alícuota sin cocina ni sección, y arranca sin elegir (DEC-COM-209)", async () => {
    await render(
      formulario(
        armarLaFicha({
          ...FICHA,
          claseDeUso: "MATERIA_PRIMA",
          seVende: false,
          admiteAlicuota: true,
          nombreDeCocina: null,
          alicuota: null,
          seccion: null,
        }),
      ),
    );
    await expect.element(campo("Alícuota de IVA")).toHaveValue("");
    expect(document.querySelector("[name=nombreDeCocina], [name=seccionDeCartaId]")).toBeNull();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("una alícuota guardada que no se ofrece sale apagada, a la vista, y no viaja (el servidor la conserva)", async () => {
    const accion = vi.fn(ok);
    await render(formulario(armarLaFicha({ ...FICHA, alicuota: "EXENTO" }), accion));
    await expect.element(campo("Alícuota de IVA")).toBeDisabled();
    await expect.element(campo("Alícuota de IVA")).toHaveValue("EXENTO");
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect(datos.has("alicuota")).toBe(false);
    expect(datos.has("seccionDeCartaId")).toBe(true);
  });

  it("una sección guardada y desactivada sale con su nombre, apagada, y no viaja (el servidor la conserva)", async () => {
    const accion = vi.fn(ok);
    const desactivada = { id: "vieja", nombre: "Postres de verano", activa: false };
    await render(formulario(armarLaFicha({ ...FICHA, seccion: desactivada }), accion));
    await expect.element(campo("Sección de la carta")).toBeDisabled();
    await expect.element(campo("Sección de la carta")).toHaveValue("vieja");
    await expect
      .element(page.getByRole("option", { name: "Postres de verano" }))
      .toBeInTheDocument();
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect(datos.has("seccionDeCartaId")).toBe(false);
    expect(datos.has("alicuota")).toBe(true);
  });

  it("un error que apunta a un campo se asocia a él (aria-invalid y aria-describedby) y no se repite debajo", async () => {
    await render(
      formulario(
        armarLaFicha(FICHA),
        rechazo({
          codigo: "CATALOGO_NOMBRE_REPETIDO",
          clave: "catalogo.error.nombre_repetido",
          presentacion: "AVISO",
          campo: "nombre",
        }),
      ),
    );
    tocar(guardar());
    const mensaje = page.getByText("Ya existe un producto con ese nombre");
    await expect.element(mensaje).toBeVisible();
    expect(document.body.textContent?.match(/Ya existe un producto con ese nombre/g)).toHaveLength(
      1,
    );
    const entrada = campo("Nombre").element();
    expect(entrada.getAttribute("aria-invalid")).toBe("true");
    const descrito = entrada.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(descrito)?.textContent).toContain(
      "Ya existe un producto con ese nombre",
    );
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it.each([
    [
      "CATALOGO_CODIGO_REPETIDO",
      "catalogo.error.codigo_repetido",
      "codigo",
      "Código interno",
      "Ya existe un producto con ese código",
    ],
    [
      "CATALOGO_CODIGO_DE_BARRAS_INVALIDO",
      "catalogo.error.codigo_de_barras_invalido",
      "codigoDeBarras",
      "Código de barras",
      "El código de barras debe tener de 8 a 14 dígitos",
    ],
    [
      "CATALOGO_ELEGI_LA_ALICUOTA",
      "catalogo.error.elegi_la_alicuota",
      "alicuota",
      "Alícuota de IVA",
      "Elegí la alícuota",
    ],
  ] as const)(
    "%s se asocia al campo «%s»",
    async (codigo, clave, campoDelError, etiqueta, mensaje) => {
      await render(
        formulario(
          armarLaFicha(FICHA),
          rechazo({ codigo, clave, presentacion: "AVISO", campo: campoDelError }),
        ),
      );
      tocar(guardar());
      await expect.element(page.getByText(mensaje)).toBeVisible();
      await expect.element(campo(etiqueta)).toHaveAttribute("aria-invalid", "true");
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    },
  );

  it("un error sin campo (el genérico) sale debajo con el patrón común y ningún campo queda inválido", async () => {
    await render(
      formulario(
        armarLaFicha(FICHA),
        rechazo({
          codigo: "CATALOGO_ACCION_NO_PERMITIDA",
          clave: "catalogo.error.accion_no_permitida",
          presentacion: "AVISO",
        }),
      ),
    );
    tocar(guardar());
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(document.querySelector("[aria-invalid=true]")).toBeNull();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("un error con un campo que la pantalla no muestra con error propio sale debajo (no se pierde)", async () => {
    await render(
      formulario(
        armarLaFicha(FICHA),
        rechazo({
          codigo: "CATALOGO_ACCION_NO_PERMITIDA",
          clave: "catalogo.error.accion_no_permitida",
          presentacion: "AVISO",
          campo: "nombreDeCocina",
        }),
      ),
    );
    tocar(guardar());
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
  });

  it("el motivo del guard sale debajo como «por qué no puedo»", async () => {
    await render(
      formulario(
        armarLaFicha(FICHA),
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
    await render(formulario(armarLaFicha(FICHA), accion, false));
    await expect.element(guardar()).toBeDisabled();
    tocar(guardar());
    expect(accion).not.toHaveBeenCalled();
  });

  it("«Controlar por lote»: solo con su control y con el stock tildado; marcada viaja como «on»", async () => {
    let enviado: FormData | null = null;
    const accion: AccionDeFormulario = (_previo, datos) => {
      enviado = datos;
      return Promise.resolve({ error: null });
    };
    const porLote = () => page.getByRole("checkbox", { name: "Controlar por lote" });
    const ficha = armarLaFicha(INSUMO);
    const sinControl = await render(
      formulario(ficha, ok, true, { marcada: true, puedeCambiar: true }),
    );
    await expect.element(porLote()).not.toBeInTheDocument();
    await sinControl.unmount();
    const sinStock = await render(
      formulario(
        ficha,
        ok,
        true,
        { marcada: false, puedeCambiar: true },
        { marcada: false, puedeCambiar: true },
      ),
    );
    await expect.element(porLote()).not.toBeInTheDocument();
    await sinStock.unmount();
    await render(
      formulario(
        ficha,
        accion,
        true,
        { marcada: true, puedeCambiar: true },
        { marcada: false, puedeCambiar: true },
      ),
    );
    await porLote().click();
    await guardar().click();
    await expect.poll(() => enviado?.get("controlarPorLote")).toBe("on");
  });

  it("una casilla apagada dice por qué, enlazado a la casilla, y axe no marca faltas", async () => {
    const motivo = "No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «X».";
    await render(
      formulario(
        armarLaFicha(INSUMO),
        ok,
        true,
        { marcada: true, puedeCambiar: false, motivo },
        {
          marcada: false,
          puedeCambiar: false,
          motivo,
        },
      ),
    );
    for (const nombre of ["Se controla el stock", "Controlar por lote"]) {
      const elemento = page.getByRole("checkbox", { name: nombre });
      await expect.element(elemento).toBeDisabled();
      await expect.element(elemento).toHaveAccessibleDescription(motivo);
    }
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("«Se controla el stock»: sin control (null) no se dibuja; con control, va marcada o no según lo guardado", async () => {
    const sin = await render(formulario(armarLaFicha(INSUMO)));
    expect(document.querySelector("[name=seControlaElStock]")).toBeNull();
    await sin.unmount();
    const marcada = await render(
      formulario(armarLaFicha(INSUMO), ok, true, { marcada: true, puedeCambiar: true }),
    );
    await expect.element(casilla()).toBeChecked();
    await marcada.unmount();
    await render(
      formulario(armarLaFicha(INSUMO), ok, true, { marcada: false, puedeCambiar: true }),
    );
    await expect.element(casilla()).not.toBeChecked();
  });

  it("«Se controla el stock»: el teclado llega a la casilla justo antes de «Guardar» y la espacio la marca y la desmarca", async () => {
    await render(
      formulario(armarLaFicha(INSUMO), ok, true, { marcada: false, puedeCambiar: true }),
    );
    (campo("Alícuota de IVA").element() as HTMLSelectElement).focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(casilla().element());
    await userEvent.keyboard(" ");
    await expect.element(dialogo()).toBeVisible();
    await userEvent.click(confirmar());
    await expect.element(casilla()).toBeChecked();
    expect(document.activeElement).toBe(casilla().element());
    await userEvent.keyboard(" ");
    await userEvent.click(confirmar());
    await expect.element(casilla()).not.toBeChecked();
    await userEvent.tab();
    expect(document.activeElement?.textContent).toBe("Guardar");
  });

  it("«Se controla el stock»: marcada viaja como «on» con el mismo «Guardar»; desmarcada no viaja", async () => {
    const accion = vi.fn(ok);
    await render(
      formulario(armarLaFicha(INSUMO), accion, true, { marcada: false, puedeCambiar: true }),
    );
    await userEvent.click(casilla());
    await userEvent.click(confirmar());
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    expect((accion.mock.calls[0]?.[1] as FormData).get("seControlaElStock")).toBe("on");
    // Tras guardar (con o sin error) la casilla sigue mostrando lo que la persona dejó: el formulario no la desmarca por su cuenta.
    await expect.element(guardar()).not.toHaveAttribute("aria-busy", "true");
    await expect.element(casilla()).toBeChecked();
    await userEvent.click(casilla());
    await userEvent.click(confirmar());
    await expect.element(casilla()).not.toBeChecked();
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(2));
    expect((accion.mock.calls[1]?.[1] as FormData).has("seControlaElStock")).toBe(false);
  });

  it("tras el aviso de cuentas abiertas el botón pasa a «Confirmar» y reenvía con la confirmación; sin el aviso nunca viaja", async () => {
    const aviso = { error: errorDeCodigo("PRODUCCION_CUENTAS_ABIERTAS") };
    const accion = vi.fn((_previo: unknown, datos: FormData) => {
      void datos;
      return Promise.resolve(accion.mock.calls.length === 1 ? aviso : { error: null });
    });
    await render(
      formulario(armarLaFicha(INSUMO), accion, true, { marcada: false, puedeCambiar: true }),
    );
    await userEvent.click(casilla());
    await userEvent.click(confirmar());
    tocar(guardar());
    await expect
      .element(
        page.getByText(
          "Hay cuentas abiertas con este plato. Al cerrarlas se descontará el plato y no sus ingredientes. ¿Confirmás?",
        ),
      )
      .toBeVisible();
    expect((accion.mock.calls[0]?.[1] as FormData).get("confirmarCuentasAbiertas")).toBeNull();
    await expect.element(guardar()).not.toBeInTheDocument();
    tocar(confirmar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(2));
    expect((accion.mock.calls[1]?.[1] as FormData).get("confirmarCuentasAbiertas")).toBe("1");
    expect((accion.mock.calls[1]?.[1] as FormData).get("seControlaElStock")).toBe("on");
  });

  it("si después del aviso cambia un dato o la casilla, vuelve «Guardar» y el reenvío ya no confirma", async () => {
    const aviso = { error: errorDeCodigo("PRODUCCION_CUENTAS_ABIERTAS") };
    const accion = vi.fn((_previo: unknown, datos: FormData) => {
      void datos;
      return Promise.resolve(aviso);
    });
    await render(
      formulario(armarLaFicha(INSUMO), accion, true, { marcada: false, puedeCambiar: true }),
    );
    await userEvent.click(casilla());
    await userEvent.click(confirmar());
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    await expect.element(page.getByRole("button", { name: "Confirmar" })).toBeVisible();
    await userEvent.fill(campo("Nombre"), "Otro nombre");
    await expect.element(guardar()).toBeVisible();
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(2));
    expect((accion.mock.calls[1]?.[1] as FormData).get("confirmarCuentasAbiertas")).toBeNull();
    await expect.element(page.getByRole("button", { name: "Confirmar" })).toBeVisible();
    await userEvent.click(casilla());
    await expect.element(dialogo()).toBeVisible();
    await userEvent.click(cancelar());
    await expect.element(guardar()).toBeVisible();
  });

  it("«Se controla el stock»: sin permiso se ve apagada con su estado real y no viaja, y axe no marca faltas", async () => {
    const accion = vi.fn(ok);
    await render(
      formulario(armarLaFicha(INSUMO), accion, true, { marcada: true, puedeCambiar: false }),
    );
    await expect.element(casilla()).toBeChecked();
    await expect.element(casilla()).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    expect((accion.mock.calls[0]?.[1] as FormData).has("seControlaElStock")).toBe(false);
  });

  it("«Se controla el stock»: tildar pide confirmación con la frase de activar; Cancelar y Escape dejan la casilla como estaba y no guardan", async () => {
    const accion = vi.fn(ok);
    await render(
      formulario(armarLaFicha(INSUMO), accion, true, { marcada: false, puedeCambiar: true }),
    );
    await userEvent.click(casilla());
    await expect.element(dialogo()).toBeVisible();
    await expect.element(page.getByText(ACTIVAR)).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.click(cancelar());
    await expect.element(casilla()).not.toBeChecked();
    expect(document.activeElement).toBe(casilla().element());
    await userEvent.click(casilla());
    await userEvent.keyboard("{Escape}");
    await expect.element(casilla()).not.toBeChecked();
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(accion).not.toHaveBeenCalled();
  });

  it("«Se controla el stock»: destildar pide confirmación con la frase de apagar; Confirmar lo aplica sin guardar, y un doble toque es un solo cambio", async () => {
    const accion = vi.fn(ok);
    await render(
      formulario(armarLaFicha(INSUMO), accion, true, { marcada: true, puedeCambiar: true }),
    );
    await userEvent.click(casilla());
    await expect.element(page.getByText(APAGAR)).toBeVisible();
    await expect.element(casilla()).toBeChecked();
    const boton = confirmar().element() as HTMLElement;
    boton.click();
    boton.click();
    await expect.element(casilla()).not.toBeChecked();
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(accion).not.toHaveBeenCalled();
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    expect((accion.mock.calls[0]?.[1] as FormData).has("seControlaElStock")).toBe(false);
  });

  it("«Se controla el stock»: sin permiso no hay diálogo y sin casilla tampoco", async () => {
    const apagada = await render(
      formulario(armarLaFicha(INSUMO), ok, true, { marcada: true, puedeCambiar: false }),
    );
    await casilla()
      .click({ force: true })
      .catch(() => undefined);
    expect(document.querySelector("dialog")?.open ?? false).toBe(false);
    await apagada.unmount();
    await render(formulario(armarLaFicha(INSUMO)));
    expect(document.querySelector("dialog")).toBeNull();
  });
});
