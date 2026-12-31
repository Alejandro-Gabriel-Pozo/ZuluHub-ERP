import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { PantallaDeComprobantesDeVentaCargados } from "./PantallaDeComprobantesDeVentaCargados.cliente";
import { PantallaDeConceptosDeVentaCargada } from "./PantallaDeConceptosDeVentaCargada";
import { PantallaDePuntosDeVentaExternos } from "./PantallaDePuntosDeVentaExternos";
import type { ConceptoDeLaLista, PuntoDeLaLista } from "./modelo-de-ventas-cargadas";
import { textosDeVentasCargadas } from "./textos-de-ventas-cargadas";

/**
 * Las pantallas de «Comprobantes de venta cargados» (CVC-3a-2) en un navegador real: el panel lateral de «Administrar» (opciones, Escape, foco que vuelve, tocar afuera no cierra, sin permiso nada), el alta de un
 * punto (lo que viaja, «Guardar» apagado, doble toque en un solo envío), el alta de un concepto (el aviso de nombre repetido, «Desactivar») y las dos pantallas de solo lectura del operador. Sin violaciones de
 * accesibilidad (axe).
 */
const textos = textosDeVentasCargadas();
const RUTAS = {
  puntos: "/ventas-cargadas/puntos-de-venta",
  conceptos: "/ventas-cargadas/conceptos",
  cargar: "/ventas-cargadas/cargar",
  importar: "/ventas-cargadas/importar",
  exportar: null,
};
const SOLO_VER = {
  ver: true,
  cargar: false,
  administrarPuntos: false,
  administrarConceptos: false,
  importar: false,
  exportar: false,
  anular: false,
  corregir: false,
  vincularCobros: false,
};
const NADA = {
  ver: false,
  cargar: false,
  anular: false,
  corregir: false,
  vincularCobros: false,
  administrarPuntos: false,
  administrarConceptos: false,
  importar: false,
  exportar: false,
};
const GENERICO = {
  codigo: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  clave: "ventas_cargadas.error.accion_no_permitida",
  presentacion: "AVISO",
} as never;
const YA_EXISTE = {
  codigo: "VENTA_SIN_EMISION_CONCEPTO_YA_EXISTE",
  clave: "ventas_cargadas.error.concepto_ya_existe",
  presentacion: "AVISO",
} as never;
type Accion = AccionDeFormulario;
const ninguna: Accion = () => Promise.resolve({ error: null });

describe("PantallaDeComprobantesDeVentaCargados (el enlace «Exportar»)", () => {
  const DIRECCION = "/ventas-cargadas/exportar?desde=2026-12-01&hasta=2026-12-31&sucursal=s1";

  it("con `exportar` y un período aplicado es un enlace a la descarga con ese período y esa sucursal; sin violaciones de accesibilidad", async () => {
    await render(
      <PantallaDeComprobantesDeVentaCargados
        ofertas={{ ...SOLO_VER, exportar: true }}
        textos={textos}
        rutas={{ ...RUTAS, exportar: DIRECCION }}
      />,
    );
    await expect
      .element(page.getByRole("link", { name: "Exportar" }))
      .toHaveAttribute("href", DIRECCION);
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("sin período aplicado (dirección nula) no se ofrece, aunque tenga el permiso", async () => {
    await render(
      <PantallaDeComprobantesDeVentaCargados
        ofertas={{ ...SOLO_VER, exportar: true }}
        textos={textos}
        rutas={{ ...RUTAS, exportar: null }}
      />,
    );
    expect(page.getByRole("link", { name: "Exportar" }).elements()).toHaveLength(0);
  });

  it("sin el permiso (el operador) no se dibuja, aunque haya una dirección", async () => {
    await render(
      <PantallaDeComprobantesDeVentaCargados
        ofertas={SOLO_VER}
        textos={textos}
        rutas={{ ...RUTAS, exportar: DIRECCION }}
      />,
    );
    expect(page.getByRole("link", { name: "Exportar" }).elements()).toHaveLength(0);
  });

  it("es el único control cuando es lo único que se ofrece (sin `ver`)", async () => {
    await render(
      <PantallaDeComprobantesDeVentaCargados
        ofertas={{ ...NADA, exportar: true }}
        textos={textos}
        rutas={{ ...RUTAS, exportar: DIRECCION }}
      />,
    );
    await expect.element(page.getByRole("link", { name: "Exportar" })).toBeVisible();
    expect(page.getByRole("button").elements()).toHaveLength(0);
  });
});

describe("PantallaDeComprobantesDeVentaCargados (el botón «Administrar» y su panel)", () => {
  it("con `ver` se dibuja solo «Administrar»; el panel arranca cerrado y no hay otro botón; sin violaciones de accesibilidad", async () => {
    await render(
      <PantallaDeComprobantesDeVentaCargados ofertas={SOLO_VER} textos={textos} rutas={RUTAS} />,
    );
    expect(page.getByRole("button").elements()).toHaveLength(1);
    await expect.element(page.getByRole("button", { name: "Administrar" })).toBeVisible();
    expect(page.getByRole("dialog").elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("sin `ver` (o sin poder leer los permisos) no se dibuja nada", async () => {
    await render(
      <PantallaDeComprobantesDeVentaCargados ofertas={NADA} textos={textos} rutas={RUTAS} />,
    );
    expect(page.getByRole("button").elements()).toHaveLength(0);
    expect(document.body.textContent).not.toContain("Administrar");
  });

  it("al tocar «Administrar» abre el panel con «Puntos de venta externos» y «Conceptos»; el foco entra en la primera opción y cada una lleva a su pantalla", async () => {
    await render(
      <PantallaDeComprobantesDeVentaCargados ofertas={SOLO_VER} textos={textos} rutas={RUTAS} />,
    );
    tocar(page.getByRole("button", { name: "Administrar" }));
    await expect.element(page.getByRole("dialog", { name: "Administrar" })).toBeVisible();
    const enlaces = page.getByRole("link").elements();
    expect(enlaces.map((e) => [e.textContent, e.getAttribute("href")])).toEqual([
      ["Puntos de venta externos", "/ventas-cargadas/puntos-de-venta"],
      ["Conceptos", "/ventas-cargadas/conceptos"],
    ]);
    await vi.waitFor(() => expect(document.activeElement).toBe(enlaces[0]));
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("Escape cierra el panel y el foco vuelve a «Administrar»", async () => {
    await render(
      <PantallaDeComprobantesDeVentaCargados ofertas={SOLO_VER} textos={textos} rutas={RUTAS} />,
    );
    const administrar = page.getByRole("button", { name: "Administrar" });
    // Un toque real enfoca el botón: el panel recuerda quién lo abrió para devolverle el foco.
    (administrar.element() as HTMLElement).focus();
    tocar(administrar);
    await expect.element(page.getByRole("dialog")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(page.getByRole("dialog").elements()).toHaveLength(0));
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(administrar.element() as HTMLElement),
    );
  });

  it("«Cerrar» cierra el panel; tocar afuera (el fondo) NO lo cierra", async () => {
    await render(
      <PantallaDeComprobantesDeVentaCargados ofertas={SOLO_VER} textos={textos} rutas={RUTAS} />,
    );
    tocar(page.getByRole("button", { name: "Administrar" }));
    await expect.element(page.getByRole("dialog")).toBeVisible();
    const dialogo = page.getByRole("dialog").element() as HTMLDialogElement;
    dialogo.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(dialogo.open).toBe(true);
    tocar(page.getByRole("button", { name: "Cerrar" }));
    await vi.waitFor(() => expect(page.getByRole("dialog").elements()).toHaveLength(0));
  });
});

const PUNTOS: readonly PuntoDeLaLista[] = [
  {
    id: "p3",
    numero: 3,
    emisorId: "e1",
    sucursalId: "s1",
    activo: true,
    version: 1,
    numerosIniciales: [
      { tipo: "FACTURA_A", numero: 10 },
      { tipo: "FACTURA_C", numero: 99 },
    ],
  },
  {
    id: "p1",
    numero: 1,
    emisorId: "e1",
    sucursalId: "s1",
    activo: false,
    version: 4,
    numerosIniciales: [],
  },
];
const EMISORES = new Map([["e1", { id: "e1", cuit: "30712345678", esPrincipal: true }]]);
const SUCURSALES = [
  { id: "s1", nombre: "Centro" },
  { id: "s2", nombre: "Norte" },
];

describe("PantallaDePuntosDeVentaExternos", () => {
  const conAlta = (accion: Accion) => ({
    accion,
    emisor: { id: "e1", cuit: "30712345678", esPrincipal: true },
    sucursales: SUCURSALES,
  });

  it("el alta con «Guardar» apagado mientras falte el número o la sucursal; la lista con los activos primero; sin violaciones de accesibilidad", async () => {
    await render(
      <PantallaDePuntosDeVentaExternos
        puntos={PUNTOS}
        emisoresPorId={EMISORES}
        alta={conAlta(ninguna)}
        textos={textos}
      />,
    );
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    await expect.element(page.getByRole("button", { name: "Guardar" })).toBeDisabled();
    await userEvent.fill(page.getByLabelText("Número del punto de venta externo"), "5");
    await expect.element(page.getByRole("button", { name: "Guardar" })).toBeDisabled();
    await userEvent.selectOptions(page.getByLabelText("Sucursal"), "s2");
    await expect.element(page.getByRole("button", { name: "Guardar" })).toBeEnabled();
    const filas = page.getByRole("listitem").elements();
    expect(filas[0]?.textContent).toContain("00003");
    expect(filas[0]?.textContent).toContain("Activo");
    expect(filas[0]?.textContent).toContain("Número inicial · Factura A");
    expect(filas[0]?.textContent).not.toContain("Factura C");
    expect(filas[1]?.textContent).toContain("00001");
    expect(filas[1]?.textContent).toContain("Desactivado");
  });

  it("manda solo lo que se escribe (número, sucursal y los cuatro iniciales); el doble toque es un solo envío", async () => {
    let liberar: () => void = () => undefined;
    const alta = vi.fn<Accion>(async () => {
      await new Promise<void>((r) => {
        liberar = r;
      });
      return { error: null };
    });
    await render(
      <PantallaDePuntosDeVentaExternos
        puntos={[]}
        emisoresPorId={EMISORES}
        alta={conAlta(alta)}
        textos={textos}
      />,
    );
    await userEvent.fill(page.getByLabelText("Número del punto de venta externo"), "7");
    await userEvent.selectOptions(page.getByLabelText("Sucursal"), "s1");
    await userEvent.fill(page.getByLabelText("Número inicial · Factura B"), "120");
    const guardar = page.getByRole("button", { name: "Guardar" });
    tocar(guardar);
    await expect.element(guardar).toHaveAttribute("aria-busy", "true");
    tocar(guardar);
    tocar(guardar);
    await vi.waitFor(() => expect(alta).toHaveBeenCalledTimes(1));
    liberar();
    const datos = alta.mock.calls[0]?.[1] as FormData;
    expect([...datos.keys()]).toEqual([
      "numero",
      "sucursal",
      "inicial-FACTURA_A",
      "inicial-FACTURA_B",
      "inicial-NOTA_CREDITO_A",
      "inicial-NOTA_DEBITO_A",
    ]);
    expect(datos.get("numero")).toBe("7");
    expect(datos.get("sucursal")).toBe("s1");
    expect(datos.get("inicial-FACTURA_B")).toBe("120");
    expect(datos.get("inicial-FACTURA_A")).toBe("");
    expect(alta).toHaveBeenCalledTimes(1);
  });

  it("un error del servidor sale con el genérico", async () => {
    const alta = vi.fn<Accion>().mockResolvedValue({ error: GENERICO });
    await render(
      <PantallaDePuntosDeVentaExternos
        puntos={[]}
        emisoresPorId={EMISORES}
        alta={conAlta(alta)}
        textos={textos}
      />,
    );
    await userEvent.fill(page.getByLabelText("Número del punto de venta externo"), "7");
    await userEvent.selectOptions(page.getByLabelText("Sucursal"), "s1");
    tocar(page.getByRole("button", { name: "Guardar" }));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
  });

  it("sin permiso de administrar (el operador) es de solo lectura: sin formulario ni botones", async () => {
    await render(
      <PantallaDePuntosDeVentaExternos
        puntos={PUNTOS}
        emisoresPorId={new Map()}
        alta={null}
        textos={textos}
      />,
    );
    expect(page.getByRole("button").elements()).toHaveLength(0);
    expect(document.querySelector("form")).toBeNull();
    expect(page.getByRole("listitem").elements()).toHaveLength(2);
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });
});

const CONCEPTOS: readonly ConceptoDeLaLista[] = [
  { id: "k1", nombre: "Alquiler de salón", alicuotaPorDefecto: "10.5", activo: true, version: 3 },
  { id: "k3", nombre: "Vario", alicuotaPorDefecto: "0", activo: false, version: 2 },
  { id: "k2", nombre: "Desayuno", alicuotaPorDefecto: "21", activo: true, version: 1 },
];

describe("PantallaDeConceptosDeVentaCargada", () => {
  it("«Nuevo concepto» vacío con «Guardar» apagado y la alícuota en 21 %; la lista con los activos primero y su alícuota; sin violaciones de accesibilidad", async () => {
    await render(
      <PantallaDeConceptosDeVentaCargada
        conceptos={CONCEPTOS}
        textos={textos}
        accionDeAlta={ninguna}
        accionDeDesactivar={() => ninguna}
      />,
    );
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    await expect.element(page.getByLabelText("Nuevo concepto")).toHaveValue("");
    await expect.element(page.getByLabelText("Alícuota por defecto")).toHaveValue("21");
    await expect.element(page.getByRole("button", { name: "Guardar" })).toBeDisabled();
    const filas = page.getByRole("listitem").elements();
    expect(filas.map((f) => f.textContent?.replace(/Desactivar|Desactivado/, "").trim())).toEqual([
      "Alquiler de salónAlícuota por defecto 10,5 %",
      "DesayunoAlícuota por defecto 21 %",
      "VarioAlícuota por defecto 0 %",
    ]);
    expect(page.getByRole("button", { name: "Desactivar" }).elements()).toHaveLength(2);
    expect(filas[2]?.querySelector("button")).toBeNull();
  });

  it("manda el nombre y la alícuota; el doble toque es un solo envío; un nombre repetido vuelve con su aviso y el resto con el genérico", async () => {
    let liberar: () => void = () => undefined;
    const alta = vi
      .fn<Accion>()
      .mockImplementationOnce(async () => {
        await new Promise<void>((r) => {
          liberar = r;
        });
        return { error: YA_EXISTE };
      })
      .mockResolvedValueOnce({ error: GENERICO });
    await render(
      <PantallaDeConceptosDeVentaCargada
        conceptos={[]}
        textos={textos}
        accionDeAlta={alta}
        accionDeDesactivar={() => ninguna}
      />,
    );
    await userEvent.fill(page.getByLabelText("Nuevo concepto"), "Desayuno");
    await userEvent.selectOptions(page.getByLabelText("Alícuota por defecto"), "10.5");
    const guardar = page.getByRole("button", { name: "Guardar" });
    tocar(guardar);
    await expect.element(guardar).toHaveAttribute("aria-busy", "true");
    tocar(guardar);
    tocar(guardar);
    await vi.waitFor(() => expect(alta).toHaveBeenCalledTimes(1));
    liberar();
    const datos = alta.mock.calls[0]?.[1] as FormData;
    expect([...datos.keys()]).toEqual(["nombre", "alicuota"]);
    expect(datos.get("nombre")).toBe("Desayuno");
    expect(datos.get("alicuota")).toBe("10.5");
    await expect.element(page.getByText("Ya existe un concepto con ese nombre.")).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    tocar(page.getByRole("button", { name: "Guardar" }));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
  });

  it("«Desactivar» llama a la acción de ESE concepto (con lo que la página ligó)", async () => {
    const acciones = new Map(
      CONCEPTOS.map((c) => [c.id, vi.fn<Accion>().mockResolvedValue({ error: GENERICO })]),
    );
    await render(
      <PantallaDeConceptosDeVentaCargada
        conceptos={CONCEPTOS}
        textos={textos}
        accionDeAlta={ninguna}
        accionDeDesactivar={(concepto) => acciones.get(concepto.id) ?? ninguna}
      />,
    );
    const primera = page.getByRole("listitem").elements()[0] as HTMLElement;
    tocar(page.elementLocator(primera.querySelector("button") as HTMLButtonElement));
    await vi.waitFor(() => expect(acciones.get("k1")).toHaveBeenCalledTimes(1));
    expect(acciones.get("k2")).not.toHaveBeenCalled();
    expect(acciones.get("k3")).not.toHaveBeenCalled();
  });

  it("sin permiso de administrar (el operador) es de solo lectura: sin «Nuevo concepto», sin «Guardar» y sin «Desactivar»", async () => {
    await render(
      <PantallaDeConceptosDeVentaCargada
        conceptos={CONCEPTOS}
        textos={textos}
        accionDeAlta={null}
        accionDeDesactivar={null}
      />,
    );
    expect(page.getByRole("button").elements()).toHaveLength(0);
    expect(document.querySelector("form")).toBeNull();
    expect(page.getByRole("listitem").elements()).toHaveLength(3);
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("la lista vacía dice «Todavía no hay conceptos. Creá el primero.» solo a quien puede crearlos", async () => {
    await render(
      <PantallaDeConceptosDeVentaCargada
        conceptos={[]}
        textos={textos}
        accionDeAlta={ninguna}
        accionDeDesactivar={() => ninguna}
      />,
    );
    await expect
      .element(page.getByText("Todavía no hay conceptos. Creá el primero."))
      .toBeVisible();
  });
});
