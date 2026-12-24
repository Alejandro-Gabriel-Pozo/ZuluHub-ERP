import { expect } from "vitest";
import estilos from "./PantallaDeCaja.module.css";

/** Los renglones «rótulo · importe» de la caja: con letra grande bajan de línea en vez de empujar la página, y nada se pisa ni se sale del renglón. */
export function renglonesSinPisarseNiSalirse(): void {
  const renglones = [...document.querySelectorAll<HTMLElement>(`.${estilos["renglon"] ?? ""}`)];
  expect(renglones.length).toBeGreaterThan(0);
  for (const r of renglones) {
    expect(r.scrollWidth).toBeLessThanOrEqual(r.clientWidth + 1);
    const cajas = [...r.children].map((c) => c.getBoundingClientRect());
    cajas.forEach((a, i) => {
      for (const b of cajas.slice(i + 1)) {
        const sePisan =
          a.left < b.right - 0.5 &&
          b.left < a.right - 0.5 &&
          a.top < b.bottom - 0.5 &&
          b.top < a.bottom - 0.5;
        expect(sePisan).toBe(false);
      }
    });
  }
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
}

/** Con letra normal en el celular y una descripción larga: el importe arranca a la altura de la descripción y termina en el borde derecho de su renglón. */
export function importesAlLadoYALaDerecha(): void {
  const importes = [
    ...document.querySelectorAll<HTMLElement>(`.${estilos["importe"] ?? ""}`),
  ].filter((i) => i.parentElement?.classList.contains(estilos["renglon"] ?? "") === true);
  expect(importes.length).toBeGreaterThan(0);
  for (const importe of importes) {
    const renglon = (importe.parentElement as HTMLElement).getBoundingClientRect();
    const caja = importe.getBoundingClientRect();
    expect(Math.abs(caja.right - renglon.right)).toBeLessThanOrEqual(1);
    const descripcion = importe.previousElementSibling;
    if (descripcion !== null) {
      expect(Math.abs(caja.top - descripcion.getBoundingClientRect().top)).toBeLessThanOrEqual(4);
    }
  }
}
