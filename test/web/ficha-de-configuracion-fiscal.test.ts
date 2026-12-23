import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import {
  FICHA_DE_CERTIFICADO_DE_ARCA,
  FICHA_DE_PUNTOS_DE_VENTA,
} from "../../src/capacidades/pantallas/ficha-de-certificado-y-puntos-de-venta";
import {
  FICHA_DE_CONFIGURACION_FISCAL,
  FICHA_DE_DATOS_FISCALES,
} from "../../src/capacidades/pantallas/ficha-de-configuracion-fiscal";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * Las fichas de Configuración fiscal no se desfasan de la realidad: sus archivos existen, todo texto que citan esos archivos está declarado con usos y fuente, cada
 * acción existe en el catálogo de permisos y cada ruta tiene su página entre los archivos. Previene: un texto nuevo sin declarar, un botón con una acción que no
 * existe o una ruta que se mueve sin que la ficha lo note.
 */
const FICHAS = {
  lista: FICHA_DE_CONFIGURACION_FISCAL,
  datos: FICHA_DE_DATOS_FISCALES,
  certificado: FICHA_DE_CERTIFICADO_DE_ARCA,
  puntosDeVenta: FICHA_DE_PUNTOS_DE_VENTA,
};
const ACCIONES = Object.values(CATALOGO_DE_MODULOS).flatMap((m) => Object.keys(m.acciones));
const PAGINAS = "apps/web/app/s/app/(operacion)";

describe.each(Object.entries(FICHAS))("ficha de Configuración fiscal: %s", (_nombre, ficha) => {
  const codigo = () => ficha.archivos.map((a) => readFileSync(a, "utf8")).join("\n");

  it("cada ruta tiene su página entre los archivos, y todos existen", () => {
    for (const ruta of ficha.rutas) expect(ficha.archivos).toContain(`${PAGINAS}${ruta}/page.tsx`);
    expect(() => codigo()).not.toThrow();
  });

  it("todo texto que citan sus archivos está declarado, existe en el catálogo y tiene usos y fuente", () => {
    const citadas = [
      ...new Set([...codigo().matchAll(/"(fiscal\.pantalla\.[a-z0-9_]+)"/g)].map((m) => m[1])),
    ].sort();
    expect(Object.keys(ficha.textos).sort()).toEqual(citadas);
    const textos: Readonly<
      Record<string, Readonly<{ usos: readonly string[]; fuente: Readonly<{ donde: string }> }>>
    > = ficha.textos;
    for (const [clave, t] of Object.entries(textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS), clave).toContain(clave);
      expect(t.usos.length, clave).toBeGreaterThan(0);
      expect(t.fuente.donde, clave).toMatch(/Pedernal-docs|catalogo-fiscal/);
    }
  });

  it("el título y el texto de cada botón están declarados, y sus acciones existen", () => {
    const declaradas = Object.keys(ficha.textos);
    for (const clave of [ficha.titulo, ...ficha.botones.map((b) => b.texto)]) {
      expect(declaradas, clave).toContain(clave);
    }
    expect(ACCIONES).toContain(ficha.acceso);
    for (const b of ficha.botones) {
      if ("envia" in b.hace) expect(ACCIONES, b.id).toContain(b.hace.envia);
    }
  });
});
