import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { InformeDeAnulacionesParaLaPantalla } from "./modelo-de-anulaciones";
import { PantallaDeAnulaciones } from "./PantallaDeAnulaciones";
import { textosDeAnulaciones } from "./textos-de-anulaciones";

/**
 * «Anulaciones» en un navegador real: los filtros dentro de un formulario GET que anda sin JavaScript, sin opción «todas»; los tres bloques con sus columnas; los totales separados por «Producto», «Cuenta» y «Ticket»; el estado solo en filas de producto; el período sin
 * anulaciones. Solo lectura. Sin violaciones de accesibilidad (axe).
 */
const NOTA = "Muestra quién registró la anulación. No indica por sí solo un error.";
const VACIO = "No hay anulaciones en este período.";
const pesos = (monto: string) => ({ moneda: "ARS", monto });
const BASE = { persona: "ana@ejemplo.com", cuando: "2026-12-25T01:30:00.000Z" };

const INFORME: InformeDeAnulacionesParaLaPantalla = {
  detalle: [
    {
      ...BASE,
      tipo: "PRODUCTO",
      producto: "Medialuna",
      cantidad: "2.0000",
      importe: pesos("1600.00"),
      motivo: "Se cayó",
      mesa: 4,
      ticket: null,
      enviada: false,
      quePaso: null,
      cuentaMostrada: false,
      aCuentaCorriente: false,
    },
    {
      ...BASE,
      tipo: "CUENTA",
      producto: null,
      cantidad: null,
      importe: pesos("500.00"),
      motivo: "Se fueron",
      mesa: null,
      ticket: null,
      enviada: null,
      quePaso: null,
      cuentaMostrada: false,
      aCuentaCorriente: false,
    },
    {
      ...BASE,
      tipo: "TICKET",
      producto: null,
      cantidad: null,
      importe: pesos("12000.00"),
      motivo: "Mal cargado",
      mesa: 2,
      ticket: 7,
      enviada: null,
      quePaso: null,
      cuentaMostrada: false,
      aCuentaCorriente: false,
    },
  ],
  porPersona: [
    { tipo: "CUENTA", persona: "ana@ejemplo.com", anulaciones: 1, importe: pesos("500.00") },
    { tipo: "PRODUCTO", persona: "ana@ejemplo.com", anulaciones: 1, importe: pesos("1600.00") },
    { tipo: "TICKET", persona: "ana@ejemplo.com", anulaciones: 1, importe: pesos("12000.00") },
  ],
  porProducto: [
    { tipo: "PRODUCTO", producto: "Medialuna", cantidad: "2.0000", importe: pesos("1600.00") },
    { tipo: "TICKET", producto: "Café", cantidad: "3.0000", importe: pesos("12000.00") },
  ],
};

const PROPS = {
  sucursales: [
    { id: "a", nombre: "Casa central" },
    { id: "b", nombre: "Puerto" },
  ],
  sucursalId: "a",
  desde: "2026-11-26",
  hasta: "2026-12-25",
  textos: textosDeAnulaciones(),
};

const celdasDeLaFila = (texto: string) =>
  [...document.querySelectorAll('[aria-label^="Detalle: "] tbody tr')]
    .map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent))
    .find((celdas) => celdas.includes(texto));

describe("PantallaDeAnulaciones", () => {
  it("los filtros van en un formulario GET, sin opción «todas»; los tres bloques con sus totales separados y las filas; sin violaciones de accesibilidad", async () => {
    await render(<PantallaDeAnulaciones {...PROPS} informe={INFORME} />);
    const formulario = document.querySelector("form");
    expect(formulario?.getAttribute("method")).toBe("get");
    expect(formulario?.getAttribute("action")).toBe("/ventas/anulaciones");
    expect([...document.querySelectorAll("select option")].map((o) => o.textContent)).toEqual([
      "Casa central",
      "Puerto",
    ]);
    await expect.element(page.getByLabelText("Desde")).toHaveValue("2026-11-26");
    await expect.element(page.getByLabelText("Hasta")).toHaveValue("2026-12-25");
    for (const titulo of ["Por persona", "Por producto", "Detalle"]) {
      await expect.element(page.getByRole("heading", { name: titulo })).toBeVisible();
    }
    await expect.element(page.getByText(NOTA)).toBeVisible();
    // Un total por tipo, rotulado; ninguno suma los tres (serían $ 14.100,00).
    const filasDe = (nombre: string) =>
      [...document.querySelectorAll(`[aria-label="${nombre}"] tbody tr`)].map((tr) =>
        [...tr.querySelectorAll("td")].map((td) => td.textContent),
      );
    expect([...document.querySelectorAll("h3")].map((h) => h.textContent)).toEqual([
      "Producto",
      "Cuenta",
      "Ticket",
      "Producto",
      "Ticket",
      "Producto",
      "Cuenta",
      "Ticket",
    ]);
    // En cuentas y tickets no hay columnas de producto, cantidad ni estado.
    const encabezadosDe = (nombre: string) =>
      [...document.querySelectorAll(`[aria-label="${nombre}"] thead th`)].map(
        (th) => th.textContent,
      );
    expect(encabezadosDe("Detalle: Cuenta")).toEqual([
      "Fecha y hora",
      "Persona",
      "Importe",
      "Motivo",
      "Mesa o ticket",
    ]);
    expect(encabezadosDe("Detalle: Ticket")).toEqual(encabezadosDe("Detalle: Cuenta"));
    expect(encabezadosDe("Por persona: Producto")).toEqual(["Persona", "Anulaciones", "Importe"]);
    expect(filasDe("Por persona: Producto")).toEqual([["ana@ejemplo.com", "1", "$ 1.600,00"]]);
    expect(filasDe("Por persona: Cuenta")).toEqual([["ana@ejemplo.com", "1", "$ 500,00"]]);
    expect(filasDe("Por persona: Ticket")).toEqual([["ana@ejemplo.com", "1", "$ 12.000,00"]]);
    expect(filasDe("Por producto: Producto")).toEqual([["Medialuna", "2", "$ 1.600,00"]]);
    expect(filasDe("Por producto: Ticket")).toEqual([["Café", "3", "$ 12.000,00"]]);
    expect(document.body.textContent).not.toContain("14.100");
    expect(celdasDeLaFila("Se cayó")).toEqual([
      "24/12/2026 22:30",
      "ana@ejemplo.com",
      "Medialuna",
      "2",
      "$ 1.600,00",
      "Se cayó",
      "Mesa 4",
      "Sin enviar",
      "",
    ]);
    expect(celdasDeLaFila("Se fueron")?.slice(2)).toEqual(["$ 500,00", "Se fueron", ""]);
    expect(celdasDeLaFila("Mal cargado")?.slice(2)).toEqual([
      "$ 12.000,00",
      "Mal cargado",
      "Ticket N.º 7",
    ]);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("de un producto enviado dice qué pasó con las palabras de la anulación, o «Sin dato»", async () => {
    const [base] = INFORME.detalle;
    if (base === undefined) throw new Error("falta la fila de producto");
    const casos = ["VOLVIO_O_NO_SE_PREPARO", "SE_PERDIO", "SIN_DATO"] as const;
    await render(
      <PantallaDeAnulaciones
        {...PROPS}
        informe={{
          ...INFORME,
          detalle: casos.map((quePaso) => ({ ...base, enviada: true, quePaso })),
        }}
      />,
    );
    const ultimas = [...document.querySelectorAll('[aria-label="Detalle: Producto"] tbody tr')].map(
      (tr) => tr.querySelector("td:last-child")?.textContent,
    );
    expect(ultimas).toEqual([
      "Volvió al stock o no se preparó",
      "Se perdió o se consumió",
      "Sin dato",
    ]);
  });

  it("en el celular cada tabla se desliza sola, no la página", async () => {
    await page.viewport(390, 844);
    await render(<PantallaDeAnulaciones {...PROPS} informe={INFORME} />);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    const zona = page.getByRole("region", { name: "Detalle: Producto" });
    await expect.element(zona).toHaveAttribute("tabindex", "0");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  // La app usa la fuente del sistema, que cambia de equipo en equipo: se mide también con una ancha.
  it.each([
    ["la del equipo", ""],
    ["una ancha", '"DejaVu Sans", Verdana, sans-serif'],
  ])(
    "a 360 px, con un nombre y un correo largos, «Por persona» entra entera (fuente: %s)",
    async (_, fuente) => {
      await page.viewport(360, 844);
      document.documentElement.style.setProperty("--tipo-familia-cuerpo", fuente || null);
      const larga = "Sofía Paz (sofia.paz.recepcion@hotel-de-prueba.example)";
      await render(
        <PantallaDeAnulaciones
          {...PROPS}
          informe={{
            ...INFORME,
            porPersona: INFORME.porPersona.map((p) => ({ ...p, persona: larga })),
          }}
        />,
      );
      const zonas = [...document.querySelectorAll('[aria-label^="Por persona: "]')];
      expect(zonas.length).toBeGreaterThan(0);
      for (const zona of zonas) {
        expect(zona.scrollWidth).toBeLessThanOrEqual(zona.clientWidth);
      }
      document.documentElement.style.removeProperty("--tipo-familia-cuerpo");
    },
  );

  it("marca en «Mesa o ticket» lo anulado con la cuenta ya mostrada y el ticket que estaba en cuenta corriente", async () => {
    const marcado = {
      ...INFORME,
      detalle: INFORME.detalle.map((d) => ({
        ...d,
        cuentaMostrada: d.tipo === "PRODUCTO",
        aCuentaCorriente: d.tipo === "TICKET",
      })),
    };
    await render(<PantallaDeAnulaciones {...PROPS} informe={marcado} />);
    expect(celdasDeLaFila("Se cayó")).toContain("Mesa 4 · Con la cuenta ya mostrada");
    expect(celdasDeLaFila("Se fueron")?.join()).not.toContain("cuenta");
    expect(celdasDeLaFila("Mal cargado")?.join()).toContain("· A cuenta corriente");
  });

  it.each(["16px", "24px", "28px"])(
    "a 360 px con letra de %s y fuente ancha, las marcas no hacen deslizar la página",
    async (letra) => {
      await page.viewport(360, 844);
      document.documentElement.style.fontSize = letra;
      document.documentElement.style.setProperty(
        "--tipo-familia-cuerpo",
        '"DejaVu Sans", Verdana, sans-serif',
      );
      await render(<PantallaDeAnulaciones {...PROPS} informe={INFORME} />);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
      document.documentElement.style.removeProperty("font-size");
      document.documentElement.style.removeProperty("--tipo-familia-cuerpo");
    },
  );

  it("sin permiso para ver personas, dice «Sin dato»: nunca «null» ni un id", async () => {
    const sinPersona = <T extends object>(filas: readonly T[]) =>
      filas.map((f) => ({ ...f, persona: null }));
    await render(
      <PantallaDeAnulaciones
        {...PROPS}
        informe={{
          detalle: sinPersona(INFORME.detalle),
          porPersona: sinPersona(INFORME.porPersona),
          porProducto: INFORME.porProducto,
        }}
      />,
    );
    await expect.element(page.getByText("Sin dato").first()).toBeVisible();
    expect(document.body.textContent).not.toContain("null");
    expect(document.body.textContent).not.toContain("@");
  });

  it("un período sin anulaciones lo dice y no dibuja tablas", async () => {
    await render(
      <PantallaDeAnulaciones
        {...PROPS}
        informe={{ detalle: [], porPersona: [], porProducto: [] }}
      />,
    );
    await expect.element(page.getByText(VACIO)).toBeVisible();
    expect(document.querySelector("table")).toBeNull();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin ninguna sucursal asignada dice a quién pedirla", async () => {
    await render(<PantallaDeAnulaciones {...PROPS} sucursales={[]} sucursalId="" informe={null} />);
    await expect
      .element(page.getByText("No tenés ninguna sucursal asignada.", { exact: false }))
      .toBeVisible();
    // En el mismo recuadro que los demás avisos, no como texto suelto.
    expect(document.querySelector('[role="status"][data-tono="info"]')?.textContent).toContain(
      "No tenés ninguna sucursal asignada.",
    );
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin sucursal elegida ofrece elegir una y no muestra ningún informe", async () => {
    await render(<PantallaDeAnulaciones {...PROPS} sucursalId="" informe={null} />);
    await expect.element(page.getByRole("combobox", { name: "Sucursal" })).toHaveValue("");
    await expect.element(page.getByText("Elegí una sucursal")).toBeInTheDocument();
    expect(document.querySelector("table")).toBeNull();
    expect(document.body.textContent).not.toContain(VACIO);
  });
});
