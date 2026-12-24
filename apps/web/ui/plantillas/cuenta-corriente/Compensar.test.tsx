import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  errorDeCodigo,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { restaurarConexion, tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { PantallaDeCompensar } from "./PantallaDeCompensar.cliente";
import type { HojaDeCompensar } from "./modelo-de-compensar";
import { textosDeCompensar } from "./textos-de-compensar";

/**
 * «Compensar cuentas» (D) en Chromium: lo que se ve, que «Compensar» solo se enciende con los dos lados iguales, qué pedido sale (total exacto, referencia, renglones), el doble toque (un solo envío con UNA clave),
 * anular con motivo, lo que apaga los botones y el genérico. Lo que valida de verdad (lados, partes, saldos, permisos, sucursal) lo decide el servidor.
 */
const refrescar = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: refrescar }) }));

type Hecho = Readonly<{ yaExistia: boolean }>;
type Accion = (pedido: unknown) => Promise<Respuesta<Hecho>>;
const HECHO: Respuesta<Hecho> = { ok: true, dato: { yaExistia: false } };
const CONEXION = { sinConexion: "Sin conexión", verificando: "Verificando", enviando: "Enviando" };

const HOJA: HojaDeCompensar = {
  parte: { id: "parte-1", nombre: "Distribuidora Ejemplo" },
  aCobrar: [
    {
      cargoId: "c1",
      fechaDeNegocio: "2026-12-12",
      venceEl: null,
      vencida: false,
      pendiente: { moneda: "ARS", monto: "1000.00" },
      documento: {
        tipo: "FACTURA_DE_VENTA",
        comprobante: "FACTURA_A",
        puntoDeVenta: 3,
        numero: 430,
      },
    },
  ],
  aPagar: [
    {
      cargoId: "p1",
      fechaDeNegocio: "2026-12-10",
      venceEl: null,
      vencida: false,
      pendiente: { moneda: "ARS", monto: "700.00" },
      documento: {
        tipo: "FACTURA_DE_COMPRA",
        comprobante: "FACTURA_B",
        puntoDeVenta: 12,
        numero: 9,
      },
    },
  ],
  compensaciones: [
    {
      compensacionId: "comp-1",
      fecha: "2026-12-15",
      importe: { moneda: "ARS", monto: "300.00" },
      referencia: "Acuerdo",
      anulada: false,
    },
    {
      compensacionId: "comp-2",
      fecha: "2026-12-14",
      importe: { moneda: "ARS", monto: "50.00" },
      referencia: null,
      anulada: true,
    },
  ],
};

async function pantalla(
  o: Partial<{ puede: boolean; compensar: Accion; anular: Accion; hoja: HojaDeCompensar }> = {},
) {
  const compensar = vi.fn<Accion>(o.compensar ?? (() => Promise.resolve(HECHO)));
  const anular = vi.fn<Accion>(o.anular ?? (() => Promise.resolve(HECHO)));
  await render(
    <PantallaDeCompensar
      hoja={o.hoja ?? HOJA}
      textos={textosDeCompensar()}
      conexion={CONEXION}
      puedeCompensar={o.puede ?? true}
      compensar={compensar}
      anular={anular}
      hrefDeLaFicha="/caja/cuenta-corriente/parte-1"
      esperaEntreVerificacionesMs={10}
    />,
  );
  return { compensar, anular };
}

/**
 * La letra del equipo cambia de máquina a máquina y la app la usa (`system-ui`): en el CI es DejaVu Sans, ancha. El celular se prueba con la de acá y con una ancha a propósito (con las letras además
 * separadas, haya o no DejaVu instalada), igual que la hoja A4.
 */
const LETRAS = [
  { letra: "la del equipo", css: "" },
  {
    letra: "una ancha",
    css: ':root { --tipo-familia-cuerpo: "DejaVu Sans", Verdana, sans-serif !important; } body * { letter-spacing: 0.02em !important; }',
  },
] as const;

function conLetra(css: string): () => void {
  const hoja = new CSSStyleSheet();
  hoja.replaceSync(css);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, hoja];
  return () => {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((h) => h !== hoja);
  };
}

const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });
const DOCUMENTOS: Readonly<Record<string, string>> = {
  "A 0003-00000430": "Factura A 0003-00000430 · 12/12/2026",
  "B 0012-00000009": "Factura B 0012-00000009 · 10/12/2026",
};
const importeDe = (documento: string) =>
  page.getByRole("textbox", {
    name: `Importe a compensar · ${DOCUMENTOS[documento] ?? documento}`,
  });

afterEach(() => {
  restaurarConexion();
  refrescar.mockClear();
});

describe("PantallaDeCompensar", () => {
  it("muestra los dos lados con el número de cada factura y solo las compensaciones vigentes; sin violaciones de accesibilidad", async () => {
    await pantalla();
    await expect.element(page.getByRole("heading", { name: "Lo que nos debe" })).toBeVisible();
    await expect.element(page.getByRole("heading", { name: "Lo que le debemos" })).toBeVisible();
    await expect.element(page.getByText("Cliente: Distribuidora Ejemplo")).toBeVisible();
    await expect
      .element(page.getByRole("cell", { name: "Factura A 0003-00000430 · 12/12/2026" }))
      .toBeVisible();
    await expect
      .element(page.getByRole("cell", { name: "Factura B 0012-00000009 · 10/12/2026" }))
      .toBeVisible();
    await expect.element(page.getByRole("heading", { name: "Resultado" })).toBeVisible();
    await expect.element(page.getByText("15/12/2026 · Acuerdo")).toBeVisible();
    await expect.element(page.getByText("14/12/2026")).not.toBeInTheDocument();
    await expect.element(boton("Compensar")).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it.each(LETRAS)(
    "las cifras quedan alineadas a la derecha y el resultado entra en el celular sin deslizar (con $letra)",
    async ({ css }) => {
      const sacarLetra = conLetra(css);
      // 358 px: el ancho que le queda al contenido en un celular de 390 (16 px de margen por lado).
      await page.viewport(358, 844);
      const grande = { moneda: "ARS", monto: "12345678.90" } as const;
      await pantalla({
        hoja: {
          ...HOJA,
          aCobrar: HOJA.aCobrar.map((c) => ({ ...c, pendiente: grande })),
          aPagar: HOJA.aPagar.map((c) => ({ ...c, pendiente: grande })),
        },
      });
      const cifras = [...document.querySelectorAll('table td[class*="numerica"]')];
      expect(cifras.length).toBeGreaterThan(8);
      expect(new Set(cifras.map((td) => getComputedStyle(td).textAlign))).toEqual(
        new Set(["right"]),
      );
      const saldo = [...document.querySelectorAll("tbody th")].find(
        (th) => th.textContent === "Saldo después",
      );
      const caja = saldo?.closest("table")?.parentElement;
      expect(caja).toBeTruthy();
      expect(caja?.scrollWidth).toBeLessThanOrEqual(caja?.clientWidth ?? 0);
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      await page.viewport(1280, 800);
      sacarLetra();
    },
  );

  it.each(LETRAS)(
    "en el celular cada movimiento es un bloque: campo a todo el ancho, «Pendiente» a la vista y la tabla sigue siendo tabla (con $letra)",
    async ({ css }) => {
      const sacarLetra = conLetra(css);
      await page.viewport(358, 844);
      await pantalla();
      const campo = importeDe("A 0003-00000430").element() as HTMLInputElement;
      const fila = campo.closest("tr") as HTMLElement;
      const tabla = campo.closest("table") as HTMLElement;
      const caja = tabla.parentElement as HTMLElement;
      expect(caja.scrollWidth).toBeLessThanOrEqual(caja.clientWidth);
      const celdaDelCampo = campo.closest("td") as HTMLElement;
      expect(celdaDelCampo.getBoundingClientRect().width).toBeCloseTo(
        fila.getBoundingClientRect().width,
        0,
      );
      const visibles = () =>
        [...fila.querySelectorAll('span[aria-hidden="true"]')]
          .filter((e) => e.getClientRects().length > 0 && e.textContent.trim().length > 1)
          .map((e) => e.textContent);
      expect(visibles()).toEqual(["Pendiente", "Importe a compensar"]);
      expect(tabla.getAttribute("role")).toBe("table");
      await expect
        .element(page.getByRole("columnheader", { name: "Movimiento" }).first())
        .toBeInTheDocument();
      expect(await violacionesDeAccesibilidad()).toEqual([]);

      // En computadora: la tabla de siempre, sin rótulo en el campo (lo dice la columna) y con el nombre completo para el lector.
      await page.viewport(1280, 800);
      expect(visibles()).toEqual([]);
      expect(getComputedStyle(fila).display).toBe("table-row");
      const etiqueta = campo.labels?.[0] as HTMLElement;
      expect(etiqueta.getBoundingClientRect().width).toBeLessThanOrEqual(1);
      await expect.element(importeDe("A 0003-00000430")).toBeVisible();
      await page.viewport(414, 896);
      sacarLetra();
    },
  );

  it.each(LETRAS)(
    "en el celular cada compensación hecha es un bloque y el motivo con «Anular» entran enteros (con $letra)",
    async ({ css }) => {
      const sacarLetra = conLetra(css);
      await page.viewport(358, 844);
      await pantalla({
        hoja: {
          ...HOJA,
          compensaciones: HOJA.compensaciones.map((c) => ({
            ...c,
            referencia: "Acuerdo firmado con la administración REF0000000000000000000000000001",
            importe: { moneda: "ARS", monto: "12345678.90" },
          })),
        },
      });
      const motivo = page.getByRole("textbox", { name: "Motivo de la anulación (obligatorio)" });
      await userEvent.fill(
        motivo,
        "Se cargó dos veces la misma factura y hay que rehacer la cuenta",
      );
      const campo = motivo.element() as HTMLInputElement;
      const tabla = campo.closest("table") as HTMLElement;
      const caja = tabla.parentElement as HTMLElement;
      expect(caja.scrollWidth).toBeLessThanOrEqual(caja.clientWidth);
      const bordes = caja.getBoundingClientRect();
      for (const elemento of [campo, boton("Anular").element()]) {
        const r = elemento.getBoundingClientRect();
        expect(r.left).toBeGreaterThanOrEqual(bordes.left);
        expect(r.right).toBeLessThanOrEqual(bordes.right);
      }
      const celda = campo.closest("td") as HTMLElement;
      const fila = campo.closest("tr") as HTMLElement;
      expect(celda.getBoundingClientRect().width).toBeCloseTo(
        fila.getBoundingClientRect().width,
        0,
      );
      expect(tabla.getAttribute("role")).toBe("table");
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      await page.viewport(1280, 800);
      expect(getComputedStyle(fila).display).toBe("table-row");
      await page.viewport(414, 896);
      sacarLetra();
    },
  );

  it("con los lados desiguales avisa y «Compensar» no sale; con los dos iguales se enciende", async () => {
    const { compensar } = await pantalla();
    await userEvent.fill(importeDe("A 0003-00000430"), "500");
    await userEvent.fill(importeDe("B 0012-00000009"), "400");
    await expect.element(page.getByText("Los dos lados tienen que sumar lo mismo")).toBeVisible();
    await expect.element(boton("Compensar")).toBeDisabled();
    await userEvent.fill(importeDe("B 0012-00000009"), "500");
    await expect
      .element(page.getByText("Los dos lados tienen que sumar lo mismo"))
      .not.toBeInTheDocument();
    await expect.element(boton("Compensar")).toBeEnabled();
    expect(compensar).not.toHaveBeenCalled();
  });

  it("un importe mayor que lo pendiente no deja compensar aunque los lados parezcan iguales", async () => {
    await pantalla();
    await userEvent.fill(importeDe("A 0003-00000430"), "700");
    await userEvent.fill(importeDe("B 0012-00000009"), "700.01");
    await expect.element(boton("Compensar")).toBeDisabled();
  });

  it("el resultado se ve antes de confirmar y cambia en vivo; cero o de más no suman y no dejan compensar", async () => {
    const { compensar } = await pantalla();
    // Los importes llevan espacios duros: se comparan las celdas con los espacios normalizados.
    const columna = (lado: string) => () =>
      [...document.querySelectorAll("table")].flatMap((tabla) => {
        const i = [...tabla.querySelectorAll("thead th")].findIndex(
          (th) => th.textContent === lado,
        );
        return i < 0
          ? []
          : [...tabla.querySelectorAll("tbody tr")].map((tr) =>
              tr.querySelectorAll("td")[i]?.textContent.replace(/\s/g, " "),
            );
      });
    await expect.poll(columna("Lo que nos debe")).toEqual(["$ 1.000,00", "$ 0,00", "$ 1.000,00"]);
    await userEvent.fill(importeDe("A 0003-00000430"), "400");
    await expect.poll(columna("Lo que nos debe")).toEqual(["$ 1.000,00", "$ 400,00", "$ 600,00"]);
    await expect.poll(columna("Lo que le debemos")).toEqual(["$ 700,00", "$ 0,00", "$ 700,00"]);
    for (const monto of ["0", "1000,01"]) {
      await userEvent.fill(importeDe("A 0003-00000430"), monto);
      await expect.poll(columna("Lo que nos debe")).toEqual(["$ 1.000,00", "$ 0,00", "$ 1.000,00"]);
      await expect.element(boton("Compensar")).toBeDisabled();
    }
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    expect(compensar).not.toHaveBeenCalled();
  });

  it("compensar manda el total, la referencia y los renglones; un doble toque manda UN pedido y relee la página", async () => {
    const { compensar } = await pantalla();
    await userEvent.fill(importeDe("A 0003-00000430"), "700");
    await userEvent.fill(importeDe("B 0012-00000009"), "700");
    await userEvent.fill(
      page.getByRole("textbox", { name: "Referencia" }),
      "  Acuerdo Distribuidora Ejemplo ",
    );
    await userEvent.dblClick(boton("Compensar"));
    await vi.waitFor(() => {
      expect(refrescar).toHaveBeenCalled();
    });
    expect(compensar).toHaveBeenCalledTimes(1);
    const { claveIdempotencia, ...resto } = compensar.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(typeof claveIdempotencia).toBe("string");
    expect(resto).toEqual({
      parteId: "parte-1",
      monto: "700.00",
      referencia: "Acuerdo Distribuidora Ejemplo",
      aCobrar: [{ cargoId: "c1", monto: "700.00" }],
      aPagar: [{ cargoId: "p1", monto: "700.00" }],
    });
  });

  it("anular pide el motivo y manda la compensación y el motivo; un doble toque manda UN pedido", async () => {
    const { anular } = await pantalla();
    await expect.element(boton("Anular")).toBeDisabled();
    await userEvent.fill(
      page.getByRole("textbox", { name: "Motivo de la anulación (obligatorio)" }),
      " Se cargó por error ",
    );
    await userEvent.dblClick(boton("Anular"));
    await expect.element(page.getByText("Anulado", { exact: true })).toBeVisible();
    expect(anular).toHaveBeenCalledTimes(1);
    const { claveIdempotencia, ...resto } = anular.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(typeof claveIdempotencia).toBe("string");
    expect(resto).toEqual({
      parteId: "parte-1",
      compensacionId: "comp-1",
      motivo: "Se cargó por error",
    });
  });

  it("sin permiso, «Compensar» y «Anular» salen apagados", async () => {
    await pantalla({ puede: false });
    await userEvent.fill(importeDe("A 0003-00000430"), "100");
    await userEvent.fill(importeDe("B 0012-00000009"), "100");
    await userEvent.fill(
      page.getByRole("textbox", { name: "Motivo de la anulación (obligatorio)" }),
      "x",
    );
    await expect.element(boton("Compensar")).toBeDisabled();
    await expect.element(boton("Anular")).toBeDisabled();
  });

  it("un rechazo del servidor muestra el genérico", async () => {
    await pantalla({
      compensar: () =>
        Promise.resolve({ ok: false, error: errorDeCodigo("CAJA_ACCION_NO_PERMITIDA") }),
    });
    await userEvent.fill(importeDe("A 0003-00000430"), "100");
    await userEvent.fill(importeDe("B 0012-00000009"), "100");
    tocar(boton("Compensar"));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
  });
});
