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
