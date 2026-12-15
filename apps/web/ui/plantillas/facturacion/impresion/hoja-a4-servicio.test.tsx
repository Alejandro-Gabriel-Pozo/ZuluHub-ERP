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
 * El bloque de servicio (versión 5 del modelo de impresión) en el A4 y en el ticket, en Chromium real: una línea antes de los renglones en el
 * A4 (en el encabezado medido de cada hoja) y tres líneas en el ticket, con los tres rótulos aprobados y las fechas como `dd/mm/aaaa`.
 * Sin período no hay nada extra. Previene: un bloque fuera del encabezado medido (desborda la hoja) o una fecha que se corre de día.
 */

const ROTULOS = ["Período Facturado Desde", "Hasta", "Fecha de Vto. para el pago"];
const FECHAS = ["10/12/2026", "13/12/2026", "13/12/2026"];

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

async function dibujarTicket(opciones: OpcionesDelComprobante) {
  const pantalla = await render(
    <div style={{ width: 360 }}>
      <ComprobanteImpreso
        comprobante={comprobanteDePrueba(opciones)}
        qrSvg={QR_DE_PRUEBA}
        formato="TICKET"
      />
    </div>,
  );
  await expect.poll(() => document.querySelector("[data-ticket]")).not.toBeNull();
  await expect
    .poll(() => reglaDePaginaAdoptada())
    .toMatch(new RegExp(`size: ${ANCHO_TICKET_MM}mm \\d+mm`));
  const ticket = document.querySelector<HTMLElement>("[data-ticket]");
  if (ticket === null) throw new Error("no hay ticket");
  return { ticket, pantalla };
}

/** Los pares «rótulo + valor» de un bloque de servicio, en orden: lo que ve quien imprime. */
const textoDelBloque = (bloque: HTMLElement): string =>
  bloque.innerText.replace(/\s+/g, " ").trim();

const esperado = ROTULOS.map((r, i) => `${r} ${FECHAS[i]}`).join(" ");

const antes = (a: Element, b: Element): boolean =>
  (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

describe("hoja A4: bloque de servicio", () => {
  it("una línea en el encabezado medido de CADA hoja, después del receptor y antes de los renglones", async () => {
    const { hojas, pantalla } = await dibujarA4({ servicio: true, renglones: 60 });
    expect(hojas.length).toBeGreaterThan(1);
    for (const hoja of hojas) {
      const encabezado = hoja.querySelector<HTMLElement>('[data-medida="encabezado"]') as Element;
      const bloques = encabezado.querySelectorAll<HTMLElement>("[data-servicio]");
      expect(bloques).toHaveLength(1);
      const bloque = bloques[0] as HTMLElement;
      expect(textoDelBloque(bloque)).toBe(esperado);
      expect(antes(bloque, hoja.querySelector("table") as Element)).toBe(true);
      const rE = encabezado.getBoundingClientRect();
      const rB = bloque.getBoundingClientRect();
      expect(rB.top).toBeGreaterThanOrEqual(rE.top - 0.5);
      expect(rB.bottom).toBeLessThanOrEqual(rE.bottom + 0.5);
      expect(hoja.scrollWidth).toBeLessThanOrEqual(hoja.clientWidth);
      expect(hoja.scrollHeight).toBeLessThanOrEqual(hoja.clientHeight);
    }
    await pantalla.unmount();
  });

  it("sin período no hay bloque ni rótulos, y con período el encabezado es más alto", async () => {
    const sin = await dibujarA4({ renglones: 8 });
    expect(sin.hojas[0]?.querySelectorAll("[data-servicio]")).toHaveLength(0);
    expect(document.body.textContent).not.toContain("Período Facturado Desde");
    const altoSin = sin.hojas[0]?.querySelector<HTMLElement>("header")?.offsetHeight ?? 0;
    await sin.pantalla.unmount();
    const con = await dibujarA4({ servicio: true, renglones: 8 });
    const altoCon = con.hojas[0]?.querySelector<HTMLElement>("header")?.offsetHeight ?? 0;
    expect(altoCon).toBeGreaterThan(altoSin);
    await con.pantalla.unmount();
  });

  it("axe sin violaciones", async () => {
    const { pantalla } = await dibujarA4({ servicio: true, renglones: 26 });
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    await pantalla.unmount();
  });
});

describe("ticket: bloque de servicio", () => {
  it("tres líneas, una por dato, después del receptor y antes de los renglones; sin período no hay nada extra", async () => {
    const sin = await dibujarTicket({});
    expect(sin.ticket.querySelectorAll("[data-servicio]")).toHaveLength(0);
    const pxSin = sin.ticket.offsetHeight;
    await sin.pantalla.unmount();
    const { ticket, pantalla } = await dibujarTicket({ servicio: true });
    const bloque = ticket.querySelector<HTMLElement>("[data-servicio]") as HTMLElement;
    expect(textoDelBloque(bloque)).toBe(esperado);
    expect(bloque.children).toHaveLength(3);
    const alturas = [...bloque.children].map((c) => Math.round(c.getBoundingClientRect().top));
    expect(new Set(alturas).size).toBe(3);
    expect(antes(bloque, ticket.querySelector("hr:nth-of-type(3)") as Element)).toBe(true);
    expect(ticket.offsetHeight).toBeGreaterThan(pxSin);
    expect(ticket.scrollWidth).toBeLessThanOrEqual(ticket.clientWidth);
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    await pantalla.unmount();
  });
});
