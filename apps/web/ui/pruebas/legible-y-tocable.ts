import { expect } from "vitest";

// Aparte de `ayudas-de-emision` para que una prueba que solo mide no traiga la pantalla de emitir (y con ella medio proyecto).
const visible = (el: Element): boolean =>
  el.closest("[hidden]") === null && el.checkVisibility({ visibilityProperty: true });

/** Cada texto visible llega a 16 px, cada control visible a 48 px de alto y la página no se corre hacia el costado. */
export function legibleYTocable(): void {
  const chicos: string[] = [];
  for (const el of document.body.querySelectorAll<HTMLElement>("*")) {
    const tieneTexto = [...el.childNodes].some(
      (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== "",
    );
    if (!tieneTexto || !visible(el)) continue;
    const tamano = Number.parseFloat(getComputedStyle(el).fontSize);
    if (tamano < 16) chicos.push(`${el.tagName.toLowerCase()} ${tamano}px: ${el.textContent}`);
  }
  expect(chicos).toEqual([]);
  const bajos: string[] = [];
  for (const el of document.body.querySelectorAll<HTMLElement>(
    "button, a[href], select, input:not([type=hidden]), textarea",
  )) {
    if (!visible(el)) continue;
    const caja = el.getBoundingClientRect();
    // El campo de un importe (`CampoImporte`) lleva el borde en su envoltura: el toque de 48 px es el de la envoltura entera.
    const alto = el.matches("input")
      ? Math.max(caja.height, el.parentElement?.getBoundingClientRect().height ?? 0)
      : caja.height;
    if (alto < 48) bajos.push(`${el.tagName.toLowerCase()} ${alto}px: ${el.textContent}`);
    if (el.matches("button") && caja.width < 48)
      bajos.push(`ancho ${caja.width}px: ${el.textContent}`);
  }
  expect(bajos).toEqual([]);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
}
