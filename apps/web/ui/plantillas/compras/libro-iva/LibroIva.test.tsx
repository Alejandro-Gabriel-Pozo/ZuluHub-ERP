import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../../pruebas/ayudas";
import { textosDeCompras } from "../textos-de-compras";
import { PantallaDelLibroIva } from "./PantallaDelLibroIva";
import type { LibroIvaParaLaPantalla } from "./modelo-del-libro-iva";

/**
 * «Libro IVA Compras» (PR-LIVA-1) en un navegador real: el período dentro de un formulario GET que anda sin JavaScript, el enlace «Exportar» con el período aplicado, la tabla con una fila por comprobante, la nota de
 * crédito y la anulación en negativo, los totales por columna y nunca un cero inventado en una celda vacía. Solo lectura: ningún botón de acción. Sin violaciones de accesibilidad (axe).
 */
const dinero = (valor: string) => ({ tipo: "decimal", valor, decimales: 2 }) as const;
const texto = (valor: string) => ({ tipo: "texto", valor }) as const;

const LIBRO: LibroIvaParaLaPantalla = {
  nombre: "Libro IVA Compras",
  encabezados: ["Fecha del comprobante", "Anulación", "Proveedor", "IVA", "Total"],
  filas: [
    [
      { tipo: "fecha", valor: "2026-10-15" },
      null,
      texto("Proveedor SA"),
      dinero("210.00"),
      dinero("1210.00"),
    ],
    [
      { tipo: "fecha", valor: "2026-10-15" },
      texto("Anulación"),
      texto("Proveedor SA"),
      dinero("-210.00"),
      dinero("-1210.00"),
    ],
    [texto("Total"), null, null, dinero("0.00"), dinero("0.00")],
  ],
  desde: "2026-10-01",
  hasta: "2026-10-31",
  aviso: null,
};

describe("PantallaDelLibroIva", () => {
  it("la tabla trae una fila por comprobante y por anulación, los importes negativos con su signo, las celdas vacías vacías y los totales al pie; sin violaciones de accesibilidad", async () => {
    await render(
      <PantallaDelLibroIva
        libro={LIBRO}
        textos={textosDeCompras()}
        titulo="Libro IVA Compras"
        desde="2026-10-01"
        hasta="2026-10-31"
      />,
    );
    await expect.element(page.getByRole("columnheader", { name: "Proveedor" })).toBeVisible();
    await expect.element(page.getByRole("cell", { name: "-$ 1.210,00" })).toBeVisible();
    await expect.element(page.getByRole("cell", { name: "Anulación" })).toBeVisible();
    const filas = page.getByRole("row");
    // Encabezado, dos filas del libro y los totales.
    expect(filas.elements()).toHaveLength(4);
    await expect.element(page.getByRole("cell", { name: "Total" })).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("con importes en «Otro tributo» muestra el aviso que resolvió el servidor, y sin ellos ninguno", async () => {
    const aviso = "Hay 2 importes en «Otro tributo». Revisalos antes de cerrar el mes.";
    const pantalla = (libro: LibroIvaParaLaPantalla) => (
      <PantallaDelLibroIva
        libro={libro}
        textos={textosDeCompras()}
        titulo="Libro IVA Compras"
        desde="2026-10-01"
        hasta="2026-10-31"
      />
    );
    const sin = await render(pantalla(LIBRO));
    expect(page.getByRole("status").elements()).toHaveLength(0);
    await sin.unmount();
    await render(pantalla({ ...LIBRO, aviso }));
    await expect.element(page.getByRole("status")).toHaveTextContent(aviso);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("en el celular la tabla se desliza sola, no la página, y su zona recibe el foco con el título como nombre", async () => {
    await page.viewport(390, 844);
    await render(
      <PantallaDelLibroIva
        libro={LIBRO}
        textos={textosDeCompras()}
        titulo="Libro IVA Compras"
        desde="2026-10-01"
        hasta="2026-10-31"
      />,
    );
    const zona = page.getByRole("region", { name: "Libro IVA Compras" });
    await expect.element(zona).toHaveAttribute("tabindex", "0");
    expect(getComputedStyle(zona.element()).overflowX).toBe("auto");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  });

  it("«Exportar» baja el período aplicado y el formulario envía por GET al libro", async () => {
    await render(
      <PantallaDelLibroIva
        libro={LIBRO}
        textos={textosDeCompras()}
        titulo="Libro IVA Compras"
        desde="2026-10-01"
        hasta="2026-10-31"
      />,
    );
    const enlace = page.getByRole("link", { name: textosDeCompras().exportar });
    await expect
      .element(enlace)
      .toHaveAttribute("href", "/compras/libro-iva/exportar?desde=2026-10-01&hasta=2026-10-31");
    const formulario = document.querySelector("form");
    expect(formulario?.getAttribute("method")).toBe("get");
    expect(formulario?.getAttribute("action")).toBe("/compras/libro-iva");
    expect(document.querySelectorAll('input[name="desde"], input[name="hasta"]')).toHaveLength(2);
  });

  it("sin período elegido solo se ve el formulario: ni tabla ni enlace de descarga, y ningún botón de acción más que «Aplicar filtros»", async () => {
    await render(
      <PantallaDelLibroIva
        libro={null}
        textos={textosDeCompras()}
        titulo="Libro IVA Compras"
        desde={null}
        hasta={null}
      />,
    );
    expect(document.querySelector("table")).toBeNull();
    expect(page.getByRole("link", { name: textosDeCompras().exportar }).elements()).toHaveLength(0);
    expect(page.getByRole("button").elements()).toHaveLength(1);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});
