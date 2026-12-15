import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILAS_DEL_MENU } from "../../apps/web/ui/navegacion/menu";

/**
 * La barra inferior marca «Compras» (y la pantalla dentro de su hoja) en TODA pantalla del área (hallazgo H7 del informe de Usuario 0: dentro de Compras la barra no marcaba el área). Cada llamada a
 * `pantallaDeOperacion` de una página de `compras/` declara `actual` con la clave de una fila real del área Compras del menú: una página nueva sin `actual`, o con una clave que no es del área, falla acá.
 * Lo que la barra hace con esa clave (marcar el área y la pantalla de la hoja) lo prueba `sesion/pantallas.test.tsx`.
 */
const PAGINAS = globSync("apps/web/app/s/app/(operacion)/compras/**/page.tsx").sort();
const CLAVES_DE_COMPRAS = new Set(
  FILAS_DEL_MENU.filter((f) => f.area === "compras").map((f) => f.clave as string),
);
// Cada llamada con sus opciones: `pantallaDeOperacion(` + `{ titulo: "…"` hasta el cierre de las opciones.
const LLAMADA = /pantallaDeOperacion\(\s*(\{[^}]*\})/g;

describe("la barra inferior marca Compras en cada pantalla del área", () => {
  it("hay páginas que mirar", () => {
    expect(PAGINAS.length).toBeGreaterThan(30);
  });

  it.each(PAGINAS)("%s declara `actual` con una fila del área Compras", (pagina) => {
    const llamadas = [...readFileSync(pagina, "utf8").matchAll(LLAMADA)].map((m) => m[1] ?? "");
    expect(llamadas.length).toBeGreaterThan(0);
    for (const opciones of llamadas) {
      const actual = /actual:\s*"([^"]+)"/.exec(opciones)?.[1];
      expect(actual, `${pagina}: ${opciones}`).toBeDefined();
      expect(CLAVES_DE_COMPRAS.has(actual ?? ""), `${pagina}: «${actual ?? ""}»`).toBe(true);
    }
  });
});
