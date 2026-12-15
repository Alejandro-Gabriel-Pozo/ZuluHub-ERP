import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { FICHA_DEL_PORTAL } from "../../src/capacidades/pantallas/ficha-del-portal";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de «Portal» no se desfasa de la realidad: sus archivos existen, sus textos están en el catálogo con su fuente, su acción existe en el módulo `vidriera`, y todo texto del catálogo que citan la
 * página, el modelo y el formulario está declarado en la ficha. Previene: un botón con una acción que no existe, un texto sin fuente y una ruta que se mueve sin que la ficha lo note.
 */
describe("ficha de la pantalla «Portal»", () => {
  const ficha = FICHA_DEL_PORTAL;

  it("sus archivos existen", () => {
    for (const archivo of ficha.archivos) expect(() => readFileSync(archivo)).not.toThrow();
  });

  it("todo texto del título y de los botones está declarado con usos y fuente, y cada clave existe en el catálogo", () => {
    const declaradas: string[] = Object.keys(ficha.textos);
    for (const clave of [ficha.titulo, ...ficha.botones.map((b) => b.texto)])
      expect(declaradas).toContain(clave);
    for (const [clave, t] of Object.entries(ficha.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio.length).toBeGreaterThan(0);
      expect(t.fuente.donde).toMatch(/Pedernal-docs/);
    }
  });

  it("los textos nuevos son los de la maqueta y nacen con su decisión pendiente; ningún otro `portal.*`", () => {
    const nuevos: [string, string][] = [
      ["portal.titulo", "Portal"],
      ["portal.aspecto", "Aspecto"],
      ["portal.modelo_a", "A · Listado de tarjetas"],
      ["portal.modelo_b", "B · Imagen con tarjetas"],
      ["portal.linea", "Nombre de la empresa"],
      ["portal.tit", "Texto debajo del nombre"],
      ["portal.enc", "Encabezado"],
      ["portal.pag", "Página"],
      ["portal.detras", "Detrás de la imagen"],
      ["portal.mostrar", "Volver a mostrar"],
      ["portal.vista_previa", "Vista previa"],
      ["portal.logo_direccion", "Dirección del logo"],
      // La página pública del comensal (E-3): sin ficha de la pantalla de configuración, con su decisión.
      ["portal.ver_la_carta", "Ver la carta de {nombre}"],
      ["portal.volver", "← PORTAL"],
      ["portal.linea_por_defecto", "Nuestros restaurantes"],
      ["portal.titulo_por_defecto", "Hacé clic en el restaurante"],
      // El título de la página (`<title>` y compartir), no el h1: lo decidió el dueño el 14/12/2026 (DEC-CAT-055).
      ["portal.titulo_de_pagina", "Cartas de {sitio}"],
    ];
    for (const [clave, texto] of nuevos) {
      const definicion = (
        CATALOGO_DE_TEXTOS as Record<string, { porDefecto: string; fuente?: unknown }>
      )[clave];
      expect(definicion?.porDefecto, clave).toBe(texto);
      // Las dos etiquetas del Aspecto las decidió el dueño el 01/12/2026 (DEC-CAT-013); el resto, la maqueta (DEC-CAT-008).
      const decision =
        clave === "portal.linea" || clave === "portal.tit"
          ? "DEC-CAT-013"
          : clave === "portal.titulo_de_pagina"
            ? "DEC-CAT-055"
            : "DEC-CAT-008";
      expect(definicion?.fuente, clave).toEqual({ decision });
    }
    expect(
      Object.keys(CATALOGO_DE_TEXTOS)
        .filter((k) => k.startsWith("portal."))
        .sort(),
    ).toEqual(nuevos.map(([k]) => k).sort());
  });

  it("todo texto del catálogo que citan la página, el modelo y el formulario está en la ficha", () => {
    const codigo = [
      "apps/web/app/s/app/(operacion)/catalogo/portal/page.tsx",
      "apps/web/ui/plantillas/portal/modelo-de-portal.ts",
      "apps/web/ui/plantillas/portal/PantallaDePortal.tsx",
      "apps/web/ui/plantillas/portal/FormularioDePortal.cliente.tsx",
      "apps/web/ui/plantillas/portal/EditorDeSucursalesDelPortal.cliente.tsx",
      "apps/web/ui/plantillas/portal/VistaPreviaDelPortal.cliente.tsx",
    ]
      .map((a) => readFileSync(a, "utf8"))
      .join("\n");
    const citadas = [
      ...new Set(
        [...codigo.matchAll(/"((?:portal|catalogo)\.(?:[a-z_]+\.)*[a-z_]+)"/g)].map(
          (m) => m[1] ?? "",
        ),
      ),
    ];
    expect(citadas.length).toBeGreaterThanOrEqual(10);
    for (const clave of citadas) expect(Object.keys(ficha.textos), clave).toContain(clave);
  });

  it("su acción existe en el módulo vidriera y es la que exige el acceso de la pantalla; todo botón la envía", () => {
    expect(Object.keys(CATALOGO_DE_MODULOS.vidriera.acciones)).toContain(ficha.acceso);
    for (const b of ficha.botones) expect("envia" in b.hace && b.hace.envia).toBe(ficha.acceso);
  });

  it("la lista de rutas es la de la página y el error y la falta de permiso salen con el genérico", () => {
    expect(ficha.rutas).toEqual(["/catalogo/portal"]);
    expect(ficha.estados).toEqual({ ERROR: "GENERICO", SIN_PERMISO: "GENERICO" });
  });
});
