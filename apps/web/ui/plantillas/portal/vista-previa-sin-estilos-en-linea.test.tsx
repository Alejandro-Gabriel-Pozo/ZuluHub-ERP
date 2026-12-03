import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { VistaPreviaDelPortal } from "./VistaPreviaDelPortal.cliente";
import { armarLaVistaPrevia, type FilaDeSucursal } from "./modelo-de-sucursales-del-portal";

/**
 * La vista previa del portal (variante B) y la CSP real de la app (`style-src 'self' 'nonce-…'`, sin `unsafe-inline`). Previene: la posición de cada zona como atributo `style=` en el HTML del servidor:
 * Chromium lo bloquea y todas las zonas quedaban amontonadas arriba a la izquierda, con los nombres encimados (el dueño lo vio en producción el 03/12/2026; el Chromium de las pruebas de componentes no aplica las
 * cabeceras de Next, por eso solo esta prueba lo ata). La posición se pone por CSSOM (`aplicarEstilos`): acá se mide en Chromium que rige. Contra la app real: `test/recorrido/portal.recorrido.ts`.
 */

/** Lo que de un HTML de servidor choca con la política: atributos `style=` (misma comprobación que `sin-estilos-en-linea.test.tsx` de la impresión). */
function atributosStyle(html: string): string[] {
  return [...html.matchAll(/<[a-z][^>]*?\sstyle\s*=/gi)].map((m) => m[0]);
}

const fila = (
  sucursalId: string,
  nombre: string,
  x: string,
  y: string,
  ancho: string,
  alto: string,
) =>
  ({
    sucursalId,
    nombre,
    enLinea: true,
    tarjetaVisible: true,
    tarjetaNombre: "",
    tarjetaTelefono: "",
    tarjetaFoto: "",
    zonaId: null,
    zonaVisible: true,
    zonaX: x,
    zonaY: y,
    zonaAncho: ancho,
    zonaAlto: alto,
    subir: "",
    bajar: "",
  }) satisfies FilaDeSucursal;

const FILAS = [
  fila("s1", "Casa central", "10,5", "20", "30", "40"),
  fila("s2", "Costa", "60", "10", "25", "25"),
];

const pantalla = () => (
  <VistaPreviaDelPortal
    titulo="Vista previa"
    variante="B"
    imagen=""
    vista={armarLaVistaPrevia(FILAS)}
  />
);

describe("VistaPreviaDelPortal y la CSP", () => {
  it("el HTML del servidor no lleva ningún atributo `style=` (violación inyectada: el detector sí lo ve)", () => {
    expect(atributosStyle(renderToStaticMarkup(pantalla()))).toEqual([]);
    // La violación de antes: la posición como atributo `style=`.
    expect(atributosStyle('<div class="zona" style="left:10%;top:20%">Costa</div>')).toHaveLength(
      1,
    );
  });

  it("la posición de cada zona rige igual (por CSSOM): en el lienzo, a su % de izquierda, de arriba, de ancho y de alto", async () => {
    await render(pantalla());
    const zonas = [...document.querySelectorAll<HTMLElement>("[data-pisada]")];
    expect(zonas.map((z) => z.textContent)).toEqual(["Casa central", "Costa"]);
    const lienzo = zonas[0]?.parentElement?.getBoundingClientRect();
    expect(lienzo).toBeDefined();
    if (lienzo === undefined) return;
    const caja = (z: HTMLElement | undefined) => z?.getBoundingClientRect();
    const a = caja(zonas[0]);
    const b = caja(zonas[1]);
    expect(((a?.left ?? 0) - lienzo.left) / lienzo.width).toBeCloseTo(0.105, 2);
    expect(((a?.top ?? 0) - lienzo.top) / lienzo.height).toBeCloseTo(0.2, 2);
    expect((a?.width ?? 0) / lienzo.width).toBeCloseTo(0.3, 2);
    expect((a?.height ?? 0) / lienzo.height).toBeCloseTo(0.4, 2);
    // Y no están amontonadas: la segunda queda a la derecha de la primera.
    expect((b?.left ?? 0) - (a?.left ?? 0)).toBeGreaterThan(lienzo.width * 0.3);
  });
});
