import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import {
  errorDeCodigo,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { restaurarConexion, tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { PantallaDeCompensar } from "./PantallaDeCompensar.cliente";
import type { HojaDeCompensar } from "./modelo-de-compensar";
import { textosDeCompensar } from "./textos-de-compensar";
import type { VentaSinFactura } from "./VentaSinFactura.cliente";

/**
 * «Compensar» una venta a cuenta sin factura autorizada (A-78): el aviso dice qué pasó y cómo seguir, ofrece solo lo que la persona puede abrir, no borra lo escrito y deja volver a tocar sin
 * recargar. Que no se escriba nada y que el permiso se exija lo prueba `ventas-facturar-saldado.test.ts`.
 */
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

type Resultado = Respuesta<Readonly<{ yaExistia: boolean }> | { sinFactura: VentaSinFactura }>;

const HOJA: HojaDeCompensar = {
  parte: { id: "parte-1", nombre: "Distribuidora Ejemplo" },
  aCobrar: [
    {
      cargoId: "c1",
      fechaDeNegocio: "2026-12-12",
      venceEl: null,
      vencida: false,
      pendiente: { moneda: "ARS", monto: "700.00" },
      documento: { tipo: "TICKET", numero: 15, esDelSalon: false },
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
  compensaciones: [],
};

const MENSAJE = "Ticket 15: Facturá primero esta venta. Después compensala.";
const PEDILE =
  "Pedile a alguien con el permiso «Facturar ventas a cuenta sin cobrar» que la facture.";

function sinFactura(o: Partial<VentaSinFactura> = {}): Resultado {
  return {
    ok: true,
    dato: {
      sinFactura: {
        error: {
          ...errorDeCodigo("CAJA_ACCION_NO_PERMITIDA"),
          clave: "ventas.error.compensar_sin_factura",
          parametros: { numero: "15" },
        },
        facturarTicketId: "t15",
        verComprobanteId: null,
        pedile: null,
        ...o,
      },
    },
  };
}

async function compensarSinFactura(primera: Resultado, antesDeTocar?: () => void) {
  const compensar = vi
    .fn<(pedido: unknown) => Promise<Resultado>>()
    .mockResolvedValueOnce(primera)
    .mockResolvedValue({ ok: true, dato: { yaExistia: false } });
  await render(
    <PantallaDeCompensar
      hoja={HOJA}
      textos={textosDeCompensar()}
      conexion={{ sinConexion: "Sin conexión", verificando: "Verificando", enviando: "Enviando" }}
      puedeCompensar
      compensar={compensar}
      anular={() => Promise.resolve({ ok: true, dato: { yaExistia: false } })}
      hrefDeLaFicha="/caja/cuenta-corriente/parte-1"
      esperaEntreVerificacionesMs={10}
    />,
  );
  for (const campo of page.getByRole("textbox", { name: /^Importe a compensar/ }).all()) {
    await campo.fill("700");
  }
  const boton = page.getByRole("button", { name: "Compensar", exact: true });
  await expect.element(boton).toBeEnabled();
  antesDeTocar?.();
  tocar(boton);
  await expect.element(page.getByText(MENSAJE)).toBeVisible();
  return { compensar, boton };
}

afterEach(() => restaurarConexion());

describe("Compensar una venta sin factura", () => {
  it("ofrece «Facturar», conserva lo escrito y al volver a tocar entra una sola vez más", async () => {
    const { compensar, boton } = await compensarSinFactura(sinFactura());
    await expect
      .element(page.getByRole("link", { name: "Facturar", exact: true }))
      .toHaveAttribute("href", "/facturacion/comprobantes/emitir/venta/t15");
    const campos = page.getByRole("textbox", { name: /^Importe a compensar/ }).all();
    for (const campo of campos) await expect.element(campo).not.toHaveValue("");
    tocar(boton);
    await expect.poll(() => compensar.mock.calls.length).toBe(2);
    await expect.element(page.getByText(MENSAJE)).not.toBeInTheDocument();
  });

  it("sin el permiso dice a quién pedírselo y no ofrece un acceso que rebota", async () => {
    await compensarSinFactura(sinFactura({ facturarTicketId: null, pedile: PEDILE }));
    await expect.element(page.getByText(PEDILE)).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Facturar", exact: true }))
      .not.toBeInTheDocument();
  });

  it("con la factura en camino lleva al comprobante", async () => {
    await compensarSinFactura(sinFactura({ facturarTicketId: null, verComprobanteId: "f1" }));
    await expect
      .element(page.getByRole("link", { name: "Ver comprobante" }))
      .toHaveAttribute("href", "/facturacion/comprobantes/f1");
  });

  it.each([
    [390, ""],
    [360, ""],
    [360, ":root { font-size: 28px !important; }"],
    // La letra cambia de máquina a máquina (en el CI es DejaVu Sans, ancha): se prueba además con una ancha a propósito.
    [
      360,
      ':root { font-size: 28px !important; --tipo-familia-cuerpo: "DejaVu Sans", Verdana, sans-serif !important; } body * { letter-spacing: 0.02em !important; }',
    ],
  ])(
    "en %i px el aviso no corre la página al costado y no hay violaciones de accesibilidad %s",
    async (ancho, css) => {
      const hoja = new CSSStyleSheet();
      hoja.replaceSync(css);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, hoja];
      try {
        await page.viewport(ancho - 32, 844);
        // La hoja sin aviso puede correrse sola a 360 con letra 28 (el campo de importe, anterior a esto): lo que se mide es que el aviso no la corra más.
        let sinAviso = 0;
        await compensarSinFactura(sinFactura({ pedile: PEDILE, facturarTicketId: "t15" }), () => {
          sinAviso = document.documentElement.scrollWidth;
        });
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
          Math.max(sinAviso, document.documentElement.clientWidth),
        );
        expect(await violacionesDeAccesibilidad()).toEqual([]);
      } finally {
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter((h) => h !== hoja);
        await page.viewport(390, 844);
      }
    },
  );

  it.each([390, 360])(
    "en %i px ningún acceso queda donde estaba «Compensar»: el segundo toque de un doble toque no sale de la hoja",
    async (ancho) => {
      try {
        await page.viewport(ancho - 32, 844);
        const compensar = () => page.getByRole("button", { name: "Compensar", exact: true });
        let antes: DOMRect | undefined;
        await compensarSinFactura(sinFactura(), () => {
          antes = compensar().element().getBoundingClientRect();
        });
        const enlace = page
          .getByRole("link", { name: "Facturar", exact: true })
          .element()
          .getBoundingClientRect();
        expect(antes).toBeDefined();
        expect(enlace.top).toBeGreaterThanOrEqual(antes?.bottom ?? Infinity);
        expect(enlace.top).toBeGreaterThan(compensar().element().getBoundingClientRect().bottom);
      } finally {
        await page.viewport(390, 844);
      }
    },
  );
});
