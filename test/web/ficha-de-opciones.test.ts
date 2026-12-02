import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { FICHA_DE_OPCIONES } from "../../src/capacidades/pantallas/ficha-de-opciones";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de las pantallas de las opciones de un producto no se desfasa de la realidad: sus archivos existen, sus textos están en el catálogo con usos y fuente, los nueve textos nuevos dicen lo que el
 * dueño aprobó el 02/12/2026 (maqueta «Opciones del administrador», versión 3) y la acción de cada botón existe en un módulo. Previene: un botón con una acción que no existe, un texto sin fuente o un
 * archivo que se mueve sin que la ficha lo note.
 */
describe("ficha de las pantallas de las opciones de un producto", () => {
  const ficha = FICHA_DE_OPCIONES;

  it("sus archivos existen", () => {
    for (const archivo of ficha.archivos) expect(() => readFileSync(archivo)).not.toThrow();
  });

  it("todo texto de un botón, rótulo o estado está declarado con usos y fuente, y cada clave existe", () => {
    const claves = [
      ...ficha.botones.map((b) => b.texto),
      ...Object.values(ficha.rotulos),
      ...Object.values(ficha.estados),
    ];
    const declaradas: string[] = Object.keys(ficha.textos);
    for (const clave of claves) expect(declaradas).toContain(clave);
    for (const [clave, t] of Object.entries(ficha.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio).toMatch(/dueño/);
      expect(t.fuente.donde).toMatch(/DEC-CAT-024|Pedernal-docs/);
    }
  });

  it("los textos nuevos dicen lo aprobado y cada uno cita DEC-CAT-024", () => {
    const aprobados = {
      "catalogo.opciones.descripcion": "Descripción",
      "catalogo.opciones.aparece_en_la_guia": "Aparece en la guía",
      "catalogo.opciones.en_la_guia": "En la guía",
      "catalogo.opciones.lleva_receta": "Lleva receta",
      "catalogo.opciones.sin_receta": "Sin receta",
      "catalogo.opciones.se_usa_en": "Se usa en {cantidad} platos",
      "catalogo.opciones.se_usa_en_uno": "Se usa en 1 plato",
      "catalogo.opciones.activar": "Activar",
      "catalogo.error.descripcion_larga": "La descripción admite hasta 120 caracteres",
      "catalogo.error.otra_persona_cambio_las_opciones":
        "Otra persona cambió las opciones. Volvé a abrir el grupo.",
    } as const;
    for (const [clave, texto] of Object.entries(aprobados)) {
      const definicion = CATALOGO_DE_TEXTOS[clave as keyof typeof aprobados] as {
        porDefecto: string;
        fuente?: { decision: string };
      };
      expect(definicion.porDefecto).toBe(texto);
      expect(definicion.fuente).toEqual({ decision: "DEC-CAT-024" });
    }
  });

  it("la acción de cada botón existe en un módulo", () => {
    const todas = Object.values(CATALOGO_DE_MODULOS).flatMap((m) => Object.keys(m.acciones));
    for (const b of ficha.botones) expect(todas).toContain(b.hace.envia);
  });

  it("la lista de rutas es la de las cuatro páginas", () => {
    expect(ficha.rutas).toEqual([
      "/catalogo/productos/[id]/opciones",
      "/catalogo/productos/[id]/opciones/[grupoId]",
      "/catalogo/productos/[id]/opciones/nuevo",
      "/catalogo/productos/[id]/opciones/variante",
    ]);
  });
});
