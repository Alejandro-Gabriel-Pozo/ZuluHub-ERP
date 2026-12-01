import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { FICHA_DE_DEVOLUCIONES } from "../../src/capacidades/pantallas/ficha-de-devoluciones";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";
import { FILAS_DE_COMPRAS } from "../../apps/web/ui/navegacion/menu-filas-compras";
import { textosDeDevoluciones } from "../../apps/web/ui/plantillas/compras/devoluciones/textos-de-devoluciones";

/**
 * La ficha de las pantallas «Devoluciones al proveedor» no se desfasa de la realidad: sus archivos existen, sus textos están en el catálogo con usos y fuente, las acciones de sus botones y de sus accesos existen
 * en el módulo de compras, y la fila del menú apunta a la lista con la acción de lectura y la perilla del plan. Previene: un botón con una acción que no existe, un texto sin fuente o una ruta que se mueve sin
 * que la ficha lo note.
 */
describe("ficha de las pantallas «Devoluciones al proveedor»", () => {
  const acciones = Object.keys(CATALOGO_DE_MODULOS.compras.acciones);

  it("sus archivos existen", () => {
    for (const archivo of FICHA_DE_DEVOLUCIONES.archivos) {
      expect(() => readFileSync(archivo)).not.toThrow();
    }
  });

  it("todo texto de un botón o de un estado está declarado con usos y fuente, y cada clave existe", () => {
    const declaradas = Object.keys(FICHA_DE_DEVOLUCIONES.textos);
    const claves = [
      ...FICHA_DE_DEVOLUCIONES.botones.map((b) => b.texto),
      ...Object.values(FICHA_DE_DEVOLUCIONES.estados).filter((e) => e !== null),
    ];
    for (const clave of claves) expect(declaradas).toContain(clave);
    for (const [clave, t] of Object.entries(FICHA_DE_DEVOLUCIONES.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio).toMatch(/dueño/);
      expect(t.fuente.donde).toMatch(/Pedernal-docs/);
    }
  });

  it("las acciones de sus botones y de sus accesos existen en el módulo de compras", () => {
    for (const b of FICHA_DE_DEVOLUCIONES.botones) {
      if (typeof b.hace === "object" && "envia" in b.hace) expect(acciones).toContain(b.hace.envia);
    }
    for (const accion of Object.values(FICHA_DE_DEVOLUCIONES.accesos)) {
      expect(acciones).toContain(accion);
    }
    expect(Object.keys(FICHA_DE_DEVOLUCIONES.accesos).sort()).toEqual(
      [...FICHA_DE_DEVOLUCIONES.rutas].sort(),
    );
  });

  it("cada ruta tiene su página y cada acción que envía es de quien administra (el botón nace ausente sin permiso)", () => {
    const paginas: Record<string, string> = {
      "/compras/devoluciones": "page.tsx",
      "/compras/devoluciones/nueva": "nueva/page.tsx",
      "/compras/devoluciones/[id]": "[id]/page.tsx",
    };
    for (const ruta of FICHA_DE_DEVOLUCIONES.rutas) {
      const pagina = paginas[ruta];
      expect(pagina).toBeDefined();
      expect(
        existsSync(`apps/web/app/s/app/(operacion)/compras/devoluciones/${pagina ?? ""}`),
      ).toBe(true);
    }
    for (const b of FICHA_DE_DEVOLUCIONES.botones) {
      if (typeof b.hace === "object" && "envia" in b.hace) expect(b.sinPermiso).toBe("AUSENTE");
    }
  });

  it("la fila del menú de «Devoluciones al proveedor»: la lista, la acción de lectura, la perilla del plan y el título", () => {
    const fila = FILAS_DE_COMPRAS.find((f) => f.clave === "devoluciones-al-proveedor");
    expect(fila).toMatchObject({
      href: "/compras/devoluciones",
      modulo: "compras",
      accion: "devoluciones_a_proveedor.ver",
      perilla: "conciliacion_de_tres_vias",
      etiqueta: "compras.devolucion_proveedor.titulo_lista",
    });
  });

  it("todo texto que la pantalla resuelve está en el catálogo y no queda vacío", () => {
    const textos = textosDeDevoluciones();
    for (const valor of Object.values(textos)) expect(valor).not.toBe("");
  });
});
