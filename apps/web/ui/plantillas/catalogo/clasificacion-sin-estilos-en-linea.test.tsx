import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { PantallaDeClasificacion } from "./PantallaDeClasificacion.cliente";
import { armarElArbol, type NodoDelArbol } from "./modelo-de-clasificacion";

/**
 * El árbol de la clasificación y la CSP real de la app (`style-src 'self' 'nonce-…'`, sin `unsafe-inline`). Previene: la sangría de cada nivel (`--nivel`) como atributo `style=` en el HTML del servidor: Chromium lo
 * bloquea, la variable queda sin valor y el árbol salía sin sangría (medido el 03/12/2026 con la vista previa del portal, que tenía el mismo defecto). El Chromium de las pruebas de componentes no aplica las
 * cabeceras de Next, por eso esta prueba ata las dos mitades: el HTML del servidor no lleva `style=` y la sangría rige igual (por CSSOM).
 */
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const nodo = (id: string, nombre: string, padreId: string | null, nivel: number): NodoDelArbol => ({
  id,
  padreId,
  nombre,
  activo: true,
  version: 1,
  nivel,
  admiteHijos: true,
  destinos: [],
});
const NODOS = [
  nodo("a", "Restaurante", null, 1),
  nodo("b", "Bebidas", "a", 2),
  nodo("c", "Cafés", "b", 3),
];
const pantalla = () => (
  <PantallaDeClasificacion arbol={armarElArbol(NODOS)} acciones={{} as never} />
);

/** Lo que de un HTML de servidor choca con la política: atributos `style=` (misma comprobación que la impresión y la vista previa del portal). */
const atributosStyle = (html: string): string[] =>
  [...html.matchAll(/<[a-z][^>]*?\sstyle\s*=/gi)].map((m) => m[0]);

describe("PantallaDeClasificacion y la CSP", () => {
  it("el HTML del servidor no lleva ningún atributo `style=` (violación inyectada: el detector sí lo ve)", () => {
    expect(atributosStyle(renderToStaticMarkup(pantalla()))).toEqual([]);
    expect(atributosStyle('<li class="fila" style="--nivel:2">Cafés</li>')).toHaveLength(1);
  });

  it("la sangría de cada nivel rige igual (por CSSOM): cada fila lleva su `--nivel` y cada nivel entra más que el anterior", async () => {
    // Las medidas de la app (`--espacio-4`) no se cargan en esta prueba: se fija una para medir la sangría.
    document.documentElement.style.setProperty("--espacio-4", "16px");
    await render(pantalla());
    const filas = [...document.querySelectorAll<HTMLElement>("li")];
    expect(filas.map((f) => f.style.getPropertyValue("--nivel"))).toEqual(["0", "1", "2"]);
    const sangria = filas.map((f) => parseFloat(getComputedStyle(f).paddingInlineStart));
    expect(sangria[0]).toBe(0);
    expect(sangria[1]).toBeGreaterThan(sangria[0] ?? 0);
    expect(sangria[2]).toBeGreaterThan(sangria[1] ?? 0);
  });
});
