import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../../pruebas/ayudas";
import { textosDeCompras } from "../textos-de-compras";
import { PantallaDelGastoPorRubro } from "./PantallaDelGastoPorRubro";
import type { GastoPorRubroParaLaPantalla } from "./modelo-del-gasto-por-rubro";

/**
 * «Gasto por rubro y sucursal» (GS-4) en un navegador real: el período dentro de un formulario GET que anda sin JavaScript, el enlace «Exportar» con el período aplicado, la tabla con sus dos columnas y su total, LA NOTA DEL IVA
 * SIEMPRE (con datos y sin ninguna fila) y la sección «Salidas con factura». Solo lectura: ningún botón de acción. Sin violaciones de accesibilidad (axe).
 */
const dinero = (valor: string) => ({ tipo: "decimal", valor, decimales: 2 }) as const;
const texto = (valor: string) => ({ tipo: "texto", valor }) as const;
const NOTA = "Las salidas de caja no discriminan IVA";

const INFORME: GastoPorRubroParaLaPantalla = {
  desde: "2026-11-01",
  hasta: "2026-11-30",
  principal: {
    nombre: "Gasto por rubro y sucursal",
    encabezados: ["Período", "Rubro", "Sucursal", "Compras", "Caja", "Total"],
    filas: [
      [
        texto("11/2026"),
        texto("Limpieza"),
        texto("Casa central"),
        dinero("10000.00"),
        dinero("500.00"),
        dinero("10500.00"),
      ],
      [
        texto("11/2026"),
        texto("Sin rubro"),
        texto("Sin sucursal (administración central)"),
        dinero("0.00"),
        dinero("7.00"),
        dinero("7.00"),
      ],
    ],
  },
  totales: [texto("Total"), null, null, dinero("10000.00"), dinero("507.00"), dinero("10507.00")],
  nota: NOTA,
  conFactura: {
    nombre: "Salidas con factura",
    encabezados: ["Período", "Rubro", "Sucursal", "Importe"],
    filas: [[texto("11/2026"), texto("Limpieza"), texto("Casa central"), dinero("605.00")]],
  },
};
const props = {
  textos: textosDeCompras(),
  titulo: "Gasto por rubro y sucursal",
  tituloDeLasSalidasConFactura: "Salidas con factura",
};

describe("PantallaDelGastoPorRubro", () => {
  it("la tabla trae sus filas y los totales al pie, la nota y la sección de salidas con factura; sin violaciones de accesibilidad", async () => {
    await render(
      <PantallaDelGastoPorRubro
        informe={INFORME}
        desde="2026-11-01"
        hasta="2026-11-30"
        {...props}
      />,
    );
    await expect.element(page.getByRole("columnheader", { name: "Compras" })).toBeVisible();
    await expect.element(page.getByRole("columnheader", { name: "Caja" })).toBeVisible();
    await expect.element(page.getByRole("cell", { name: "Sin rubro" })).toBeVisible();
    await expect.element(page.getByText(NOTA)).toBeVisible();
    await expect.element(page.getByRole("heading", { name: "Salidas con factura" })).toBeVisible();
    // Principal: encabezado, dos filas y los totales; salidas con factura: encabezado y una fila.
    expect(page.getByRole("row").elements()).toHaveLength(6);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("en el celular cada tabla se desliza sola, no la página, y su zona recibe el foco con su título como nombre", async () => {
    await page.viewport(390, 844);
    await render(
      <PantallaDelGastoPorRubro
        informe={INFORME}
        desde="2026-10-01"
        hasta="2026-10-31"
        {...props}
      />,
    );
    for (const nombre of ["Gasto por rubro y sucursal", "Salidas con factura"]) {
      const zona = page.getByRole("region", { name: nombre });
      await expect.element(zona).toHaveAttribute("tabindex", "0");
      expect(getComputedStyle(zona.element()).overflowX).toBe("auto");
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  });

  it("la nota se ve aunque no haya ninguna fila (el filtro no trae nada)", async () => {
    await render(
      <PantallaDelGastoPorRubro
        informe={{
          ...INFORME,
          principal: { ...INFORME.principal, filas: [] },
          conFactura: { ...INFORME.conFactura, filas: [] },
        }}
        desde="2026-11-01"
        hasta="2026-11-30"
        {...props}
      />,
    );
    await expect.element(page.getByText(NOTA)).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("«Exportar» baja el período aplicado y el formulario envía por GET al informe", async () => {
    await render(
      <PantallaDelGastoPorRubro
        informe={INFORME}
        desde="2026-11-01"
        hasta="2026-11-30"
        {...props}
      />,
    );
    await expect
      .element(page.getByRole("link", { name: textosDeCompras().exportar }))
      .toHaveAttribute(
        "href",
        "/compras/gasto-por-rubro/exportar?desde=2026-11-01&hasta=2026-11-30",
      );
    const formulario = document.querySelector("form");
    expect(formulario?.getAttribute("method")).toBe("get");
    expect(formulario?.getAttribute("action")).toBe("/compras/gasto-por-rubro");
    expect(document.querySelectorAll('input[name="desde"], input[name="hasta"]')).toHaveLength(2);
  });

  it("sin período elegido solo se ve el formulario: ni tabla, ni nota, ni enlace de descarga, y ningún botón más que «Aplicar filtros»", async () => {
    await render(<PantallaDelGastoPorRubro informe={null} desde={null} hasta={null} {...props} />);
    expect(document.querySelector("table")).toBeNull();
    expect(page.getByRole("link", { name: textosDeCompras().exportar }).elements()).toHaveLength(0);
    expect(page.getByRole("button").elements()).toHaveLength(1);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});
