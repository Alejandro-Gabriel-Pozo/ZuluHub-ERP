import type { ReactNode } from "react";
import { expect } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ArmazonDeOperacion } from "../plantillas/sesion/ArmazonDeOperacion";
import { violacionesDeAccesibilidad } from "./ayudas";
import "../tokens.css";

/**
 * Apoyo de las pruebas de ancho de los avisos con salida (DEC-RES-171): la pantalla dentro del armazón, a 360 y 390 px con letra 16, 28 y 34 (las tipografías del CI son otras: a 28 solo no alcanza).
 * Quien lo use simula `next/navigation` (lo pide el armazón). No es una prueba.
 */
export const ANCHOS_Y_LETRAS = [
  [360, 16],
  [390, 16],
  [360, 28],
  [390, 28],
  [360, 34],
  [390, 34],
] as const;

export const dentroDelArmazon = (hijos: ReactNode) => (
  <ArmazonDeOperacion
    titulo="Reserva"
    actual="comprobantes"
    marca="Hotel del Lago"
    empresa="Café del Puerto"
    modulos={[
      {
        clave: "comprobantes",
        href: "/facturacion/comprobantes",
        etiqueta: "Comprobantes",
        icono: "comprobantes",
      },
    ]}
  >
    {hijos}
  </ArmazonDeOperacion>
);

export async function conAnchoYLetra(
  ancho: number,
  letra: number,
  probar: () => Promise<void>,
): Promise<void> {
  const antes = document.documentElement.style.fontSize;
  document.documentElement.style.fontSize = `${String(letra)}px`;
  await page.viewport(ancho, 3000);
  try {
    await probar();
  } finally {
    document.documentElement.style.fontSize = antes;
    await page.viewport(390, 844);
  }
}

/** Ni la página ni nada de su contenido se sale hacia el costado: se mide cada elemento, porque un contenedor que recorta escondería el desborde de la página. */
export function sinDesborde(ancho: number): void {
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
  const principal = document.querySelector("main");
  expect(principal).not.toBeNull();
  const fuera = [...(principal?.querySelectorAll<HTMLElement>("*") ?? [])]
    .filter((el) => el.closest("[hidden], dialog") === null && el.checkVisibility())
    .filter((el) => {
      const caja = el.getBoundingClientRect();
      // 1 px es del lector de pantalla (lo que no se ve).
      if (caja.width <= 1) return false;
      const seSaleSuTexto =
        getComputedStyle(el).display !== "inline" && el.scrollWidth > el.clientWidth + 1;
      return caja.left < -0.5 || caja.right > ancho + 0.5 || seSaleSuTexto;
    })
    .map((el) => `${el.tagName.toLowerCase()} ${el.textContent ?? ""}`);
  expect(fuera).toEqual([]);
}

/** La salida se toca con el dedo (48 px) y, llegando con Tab, se ve dónde está el foco. */
export async function salidaTocableConFoco(salida: Element): Promise<void> {
  expect(salida.getBoundingClientRect().height).toBeGreaterThanOrEqual(48);
  (document.activeElement as HTMLElement | null)?.blur();
  for (let i = 0; i < 40 && document.activeElement !== salida; i += 1) await userEvent.tab();
  expect(document.activeElement).toBe(salida);
  const estilo = getComputedStyle(salida);
  expect(estilo.outlineStyle).toBe("solid");
  expect(Number.parseFloat(estilo.outlineWidth)).toBeGreaterThanOrEqual(3);
}

export async function sinFallasDeAccesibilidad(): Promise<void> {
  expect(await violacionesDeAccesibilidad()).toEqual([]);
}
