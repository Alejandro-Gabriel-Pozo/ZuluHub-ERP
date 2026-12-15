import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { violacionesDeAccesibilidad } from "../../../pruebas/ayudas";
import {
  comprobanteDePrueba,
  esperarLasHojas,
  QR_DE_PRUEBA,
  reglaDePaginaAdoptada,
  type OpcionesDelComprobante,
} from "./ayudas-de-impresion";
import { ComprobanteImpreso } from "./ComprobanteImpreso.cliente";
import { ANCHO_TICKET_MM } from "./geometria";

/**
 * El logo de la empresa en la hoja A4 (DEC-FIS-052), en Chromium real: arriba a la izquierda junto al nombre, en el encabezado medido de CADA hoja, de
 * lado fijo y dentro del encabezado; sin logo la hoja sale como siempre, sin hueco; el ticket no lo lleva. Es decorativo (`alt` vacío).
 */

const PNG_1X1 =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

async function dibujarA4(opciones: OpcionesDelComprobante) {
  const pantalla = await render(
    <div style={{ width: 360 }}>
      <ComprobanteImpreso
        comprobante={comprobanteDePrueba(opciones)}
        qrSvg={QR_DE_PRUEBA}
        formato="A4"
      />
    </div>,
  );
  return { hojas: await esperarLasHojas(), pantalla };
}

describe("hoja A4: logo de la empresa", () => {
  it("sale una vez en el encabezado de cada hoja, a la izquierda de la letra y dentro del encabezado", async () => {
    const { hojas, pantalla } = await dibujarA4({ logo: PNG_1X1, renglones: 60 });
    expect(hojas.length).toBeGreaterThan(1);
    for (const hoja of hojas) {
      const encabezado = hoja.querySelector<HTMLElement>('[data-medida="encabezado"]');
      const logos = encabezado?.querySelectorAll<HTMLImageElement>("[data-logo]") ?? [];
      expect(logos).toHaveLength(1);
      const logo = logos[0] as HTMLImageElement;
      expect(logo.getAttribute("src")).toBe(PNG_1X1);
      expect(logo.getAttribute("alt")).toBe("");
      const r = logo.getBoundingClientRect();
      const e = (encabezado as HTMLElement).getBoundingClientRect();
      expect(r.width).toBeGreaterThan(0);
      expect(r.width).toBeCloseTo(r.height, 0);
      expect(r.top).toBeGreaterThanOrEqual(e.top - 0.5);
      expect(r.bottom).toBeLessThanOrEqual(e.bottom + 0.5);
      expect(r.right).toBeLessThan(e.left + e.width / 2);
    }
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    await pantalla.unmount();
  });

  it("sin logo no hay imagen ni hueco: el alto del encabezado no crece", async () => {
    const sin = await dibujarA4({ renglones: 8 });
    expect(sin.hojas[0]?.querySelectorAll("[data-logo]")).toHaveLength(0);
    const altoSin = sin.hojas[0]?.querySelector<HTMLElement>("header")?.offsetHeight ?? 0;
    await sin.pantalla.unmount();
    const con = await dibujarA4({ logo: PNG_1X1, renglones: 8 });
    const altoCon = con.hojas[0]?.querySelector<HTMLElement>("header")?.offsetHeight ?? 0;
    expect(altoCon).toBeGreaterThanOrEqual(altoSin);
    await con.pantalla.unmount();
  });

  it("el ticket de 80 mm no lleva logo", async () => {
    const pantalla = await render(
      <div style={{ width: 360 }}>
        <ComprobanteImpreso
          comprobante={comprobanteDePrueba({ logo: PNG_1X1 })}
          qrSvg={QR_DE_PRUEBA}
          formato="TICKET"
        />
      </div>,
    );
    await expect.poll(() => document.querySelector("[data-ticket]")).not.toBeNull();
    await expect
      .poll(() => reglaDePaginaAdoptada())
      .toMatch(new RegExp(`size: ${ANCHO_TICKET_MM}mm \\d+mm`));
    expect(document.querySelectorAll("[data-logo]")).toHaveLength(0);
    await pantalla.unmount();
  });
});
