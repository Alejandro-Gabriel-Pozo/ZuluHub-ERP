import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { FICHA_DE_ORDENES } from "../../src/capacidades/pantallas/ficha-de-ordenes";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";
import { FILAS_DE_COMPRAS } from "../../apps/web/ui/navegacion/menu-filas-compras";
import { textosDeOrdenes } from "../../apps/web/ui/plantillas/compras/ordenes/textos-de-ordenes";

/**
 * La ficha de las pantallas «Órdenes de compra» no se desfasa de la realidad: sus archivos existen, sus textos están en el catálogo con usos y fuente, las acciones de sus botones y de sus accesos existen en el módulo
 * de compras, y la fila del menú apunta a la lista con la acción de lectura y la perilla del plan. Previene: un botón con una acción que no existe, un texto sin fuente o una ruta que se mueve sin que la ficha lo note.
 */
describe("ficha de las pantallas «Órdenes de compra»", () => {
  const acciones = Object.keys(CATALOGO_DE_MODULOS.compras.acciones);

  it("sus archivos existen", () => {
    for (const archivo of FICHA_DE_ORDENES.archivos) {
      expect(() => readFileSync(archivo)).not.toThrow();
    }
  });

  it("todo texto de un botón o de un estado está declarado con usos y fuente, y cada clave existe", () => {
    const claves = [
      ...FICHA_DE_ORDENES.botones.map((b) => b.texto),
      ...Object.values(FICHA_DE_ORDENES.estados),
    ];
    for (const clave of claves) expect(Object.keys(FICHA_DE_ORDENES.textos)).toContain(clave);
    for (const [clave, t] of Object.entries(FICHA_DE_ORDENES.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio).toMatch(/dueño/);
      expect(t.fuente.donde).toMatch(/Pedernal-docs/);
    }
  });

  it("las acciones de sus botones y de sus accesos existen en el módulo de compras", () => {
    for (const b of FICHA_DE_ORDENES.botones) {
      if ("envia" in b.hace) expect(acciones).toContain(b.hace.envia);
    }
    for (const accion of Object.values(FICHA_DE_ORDENES.accesos)) {
      expect(acciones).toContain(accion);
    }
    expect(Object.keys(FICHA_DE_ORDENES.accesos).sort()).toEqual(
      [...FICHA_DE_ORDENES.rutas].sort(),
    );
  });

  it("cada ruta tiene su página y cada acción que envía es de quien administra (el botón nace ausente sin permiso)", () => {
    const paginas: Record<string, string> = {
      "/compras/ordenes": "page.tsx",
      "/compras/ordenes/nueva": "nueva/page.tsx",
      "/compras/ordenes/[id]": "[id]/page.tsx",
    };
    for (const ruta of FICHA_DE_ORDENES.rutas) {
      const pagina = paginas[ruta];
      expect(pagina).toBeDefined();
      expect(existsSync(`apps/web/app/s/app/(operacion)/compras/ordenes/${pagina ?? ""}`)).toBe(
        true,
      );
    }
    for (const b of FICHA_DE_ORDENES.botones) {
      if ("envia" in b.hace) expect(b.sinPermiso).toBe("AUSENTE");
    }
  });

  it("crear, pedir y anular son de gerente y administrador: el operador no ve ningún botón que escriba", async () => {
    const { PERMISOS_DE_COMPRAS } =
      await import("../../src/capacidades/permisos/permisos-de-compras");
    for (const accion of [
      "ordenes_de_compra.crear",
      "ordenes_de_compra.pedir",
      "ordenes_de_compra.anular",
    ] as const) {
      expect(PERMISOS_DE_COMPRAS[accion]).toEqual(["GERENTE", "ADMINISTRADOR"]);
    }
    expect(PERMISOS_DE_COMPRAS["ordenes_de_compra.ver"]).toContain("OPERADOR");
  });

  it("la fila del menú de «Órdenes de compra»: la lista, la acción de lectura, la perilla de tres vías y el título aprobado", () => {
    const fila = FILAS_DE_COMPRAS.find((f) => f.clave === "ordenes-de-compra");
    expect(fila).toMatchObject({
      href: "/compras/ordenes",
      modulo: "compras",
      accion: "ordenes_de_compra.ver",
      perilla: "conciliacion_de_tres_vias",
      etiqueta: "compras.orden.ordenes_de_compra",
    });
  });

  it("todo texto que la pantalla resuelve está en la ficha (nada sin declarar)", () => {
    const declarados = new Set(Object.keys(FICHA_DE_ORDENES.textos));
    for (const [nombre, valor] of Object.entries(textosDeOrdenes())) {
      expect(valor, nombre).not.toBe("");
      const clave = Object.keys(CATALOGO_DE_TEXTOS).find(
        (c) =>
          CATALOGO_DE_TEXTOS[c as keyof typeof CATALOGO_DE_TEXTOS].porDefecto === valor &&
          declarados.has(c),
      );
      expect(clave, `${nombre}: «${valor}» no está en la ficha`).toBeDefined();
    }
  });
});
