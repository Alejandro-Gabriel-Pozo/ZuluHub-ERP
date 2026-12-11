import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { TEXTOS, productoDePrueba } from "./datosDePrueba";
import { ItemDelLibro } from "./ItemDelLibro";
import { ItemDeVidriera } from "./ItemDeVidriera";

/**
 * Tocar un plato abre su tarjeta solo si el navegador puede abrirla (`<dialog>` con `showModal`); si no, el toque deja seguir al enlace a la página del producto (antes: `preventDefault` y nada más, «no pasó nada» en un iPhone).
 */
const producto = productoDePrueba("Milanesa", 4500);

/** Anota si el toque llegó sin cancelar y lo cancela, para que la prueba no navegue de verdad. */
function anotarSiNavega(): { navego: () => boolean } {
  let navego = false;
  const alTocar = (evento: Event) => {
    navego = !evento.defaultPrevented;
    evento.preventDefault();
  };
  document.addEventListener("click", alTocar);
  cierres.push(() => document.removeEventListener("click", alTocar));
  return { navego: () => navego };
}
const enlace = () => document.querySelector("a") as HTMLAnchorElement;
const cierres: (() => void)[] = [];
afterEach(() => {
  for (const cerrar of cierres.splice(0)) cerrar();
  vi.restoreAllMocks();
});

const COMPONENTES = [
  [
    "ItemDelLibro",
    (alAbrir: () => void) => (
      <ul>
        <ItemDelLibro producto={producto} textos={TEXTOS} alAbrir={alAbrir} indice="i1" />
      </ul>
    ),
  ],
  [
    "ItemDeVidriera",
    (alAbrir: () => void) => (
      <ul>
        <ItemDeVidriera producto={producto} textos={TEXTOS} alAbrir={alAbrir} prioridad={false} />
      </ul>
    ),
  ],
] as const;

describe.each(COMPONENTES)("%s al tocar el plato", (_nombre, dibujar) => {
  it("con `<dialog>` modal abre la tarjeta y no navega", async () => {
    const alAbrir = vi.fn();
    const { navego } = anotarSiNavega();
    await render(dibujar(alAbrir));
    enlace().click();
    expect(alAbrir).toHaveBeenCalledTimes(1);
    expect(navego()).toBe(false);
  });

  it("sin `showModal` no abre nada y deja seguir al enlace (la página del producto)", async () => {
    const original = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
      value: undefined,
      configurable: true,
    });
    cierres.push(() => {
      if (original !== undefined)
        Object.defineProperty(HTMLDialogElement.prototype, "showModal", original);
    });
    const alAbrir = vi.fn();
    const { navego } = anotarSiNavega();
    await render(dibujar(alAbrir));
    enlace().click();
    expect(alAbrir).not.toHaveBeenCalled();
    expect(navego()).toBe(true);
  });
});
