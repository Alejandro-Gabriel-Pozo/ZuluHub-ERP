import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { FICHA_DE_ACTIVAR_FACTURACION } from "../../src/capacidades/pantallas/ficha-de-activar-facturacion";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de «Activar facturación» no se desfasa de la realidad (DEC-FIS-049): sus archivos existen, sus textos están en el catálogo con sus usos y su fuente,
 * sus acciones están declaradas y todo texto del catálogo que cita el modelo, la pantalla y la página está declarado en la ficha. Los textos NV de la maqueta (ruta
 * del servicio, de «Adherir servicio» y del punto de venta bloqueado, y la columna «Sistema») no están en el catálogo. Previene: un texto sin fuente, un botón con una
 * acción que no existe o una ruta que se mueve sin que la ficha lo note.
 */
describe("ficha de la pantalla «Activar facturación»", () => {
  const ficha = FICHA_DE_ACTIVAR_FACTURACION;

  it("sus archivos existen", () => {
    for (const archivo of ficha.archivos) expect(() => readFileSync(archivo)).not.toThrow();
  });

  it("todo texto de un botón o del título está declarado, y cada clave existe con usos y fuente", () => {
    const declaradas: string[] = Object.keys(ficha.textos);
    for (const clave of [ficha.titulo, ...ficha.botones.map((b) => b.texto)]) {
      expect(declaradas).toContain(clave);
    }
    for (const [clave, t] of Object.entries(ficha.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS), clave).toContain(clave);
      expect(t.usos.length, clave).toBeGreaterThan(0);
      expect(t.fuente.decidio, clave).toMatch(/dueño/);
      expect(t.fuente.donde, clave).toMatch(/Pedernal-docs|catalogo-fiscal/);
    }
  });

  it("los textos nuevos del catálogo nacen con su decisión (DEC-FIS-049)", () => {
    const nuevas = Object.keys(ficha.textos).filter((c) =>
      c.startsWith("fiscal.pantalla.activar_"),
    );
    expect(nuevas).toHaveLength(12);
    for (const clave of nuevas) {
      const definicion = (
        CATALOGO_DE_TEXTOS as Record<string, { usos?: unknown; fuente?: unknown }>
      )[clave];
      expect(definicion?.usos, clave).toBeDefined();
      expect(definicion?.fuente, clave).toEqual({ decision: "DEC-FIS-049" });
    }
  });

  it("lo no verificado queda afuera: ni ruta del servicio, ni de adherir, ni del punto de venta bloqueado, ni «Sistema»", () => {
    const claves = Object.keys(CATALOGO_DE_TEXTOS);
    for (const fuera of [
      "activar_ruta_servicio",
      "activar_ruta_adherir_pv",
      "activar_ruta_pv_editar",
      "activar_reconocer",
    ]) {
      expect(
        claves.some((c) => c.endsWith(fuera)),
        fuera,
      ).toBe(false);
    }
  });

  it("todo texto del catálogo que citan la pantalla, el modelo y la página está en la ficha", () => {
    const codigo = ficha.archivos.map((a) => readFileSync(a, "utf8")).join("\n");
    const citadas = [
      ...new Set([...codigo.matchAll(/"(fiscal\.pantalla\.[a-z_]+)"/g)].map((m) => m[1] ?? "")),
    ];
    expect(citadas.length).toBeGreaterThan(10);
    for (const clave of citadas) expect(Object.keys(ficha.textos), clave).toContain(clave);
  });

  it("sus acciones existen y el acceso es el de «Pasar a producción»", () => {
    const acciones = [
      ...Object.keys(CATALOGO_DE_MODULOS.facturacion.acciones),
      ...Object.keys(CATALOGO_DE_MODULOS.administracion.acciones),
    ];
    expect(ficha.acceso).toBe("puntos_de_venta.cambiar_ambiente");
    expect(acciones).toContain(ficha.acceso);
    for (const b of ficha.botones) {
      if ("envia" in b.hace) expect(acciones).toContain(b.hace.envia);
    }
  });

  it("la ruta es la de la página y queda sin fila nueva de menú", () => {
    expect(ficha.rutas).toEqual(["/configuracion-fiscal/puntos-de-venta/[id]/activar"]);
  });
});
