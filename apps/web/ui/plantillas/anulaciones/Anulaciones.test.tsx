import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { InformeDeAnulacionesParaLaPantalla } from "./modelo-de-anulaciones";
import { PantallaDeAnulaciones } from "./PantallaDeAnulaciones";
import { textosDeAnulaciones } from "./textos-de-anulaciones";

/**
 * «Anulaciones» en un navegador real: los filtros dentro de un formulario GET que anda sin JavaScript, sin opción «todas»; los tres bloques con sus columnas; la nota de «Por persona»; el estado solo en filas de producto; el período sin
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
    },
  ],
  porPersona: [{ persona: "ana@ejemplo.com", anulaciones: 3, importe: pesos("14100.00") }],
  porProducto: [{ producto: "Medialuna", cantidad: "2.0000", importe: pesos("1600.00") }],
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
  [...document.querySelectorAll("tbody tr")]
    .map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent))
    .find((celdas) => celdas.includes(texto));

describe("PantallaDeAnulaciones", () => {
  it("los filtros van en un formulario GET, sin opción «todas»; los tres bloques, la nota y las filas; sin violaciones de accesibilidad", async () => {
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
    expect(celdasDeLaFila("Se cayó")).toEqual([
      "24/12/2026 22:30",
      "ana@ejemplo.com",
      "Medialuna",
      "2",
      "$ 1.600,00",
      "Se cayó",
      "Mesa 4",
      "Sin enviar",
    ]);
    expect(celdasDeLaFila("Se fueron")?.slice(2)).toEqual([
      "Cuenta",
      "",
      "$ 500,00",
      "Se fueron",
      "",
      "",
    ]);
    expect(celdasDeLaFila("Mal cargado")?.slice(2)).toEqual([
      "Ticket",
      "",
      "$ 12.000,00",
      "Mal cargado",
      "Ticket N.º 7",
      "",
    ]);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("en el celular cada tabla se desliza sola, no la página", async () => {
    await page.viewport(390, 844);
    await render(<PantallaDeAnulaciones {...PROPS} informe={INFORME} />);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    const zona = page.getByRole("region", { name: "Detalle" });
    await expect.element(zona).toHaveAttribute("tabindex", "0");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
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

  it("sin sucursal elegida ofrece elegir una y no muestra ningún informe", async () => {
    await render(<PantallaDeAnulaciones {...PROPS} sucursalId="" informe={null} />);
    await expect.element(page.getByRole("combobox", { name: "Sucursal" })).toHaveValue("");
    await expect.element(page.getByText("Elegí una sucursal")).toBeInTheDocument();
    expect(document.querySelector("table")).toBeNull();
    expect(document.body.textContent).not.toContain(VACIO);
  });
});
