import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FICHA_DE_SITIO as ficha } from "../../src/capacidades/pantallas/ficha-de-sitio";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

describe("ficha de «Sitio»", () => {
  it("sus archivos existen y su ruta tiene página", () => {
    for (const archivo of ficha.archivos) expect(existsSync(archivo), archivo).toBe(true);
    expect(ficha.archivos).toContain("apps/web/app/s/app/(operacion)/catalogo/sitio/page.tsx");
  });

  it("cada texto de la ficha existe, y el modelo y la pantalla no usan otro", () => {
    for (const clave of Object.keys(ficha.textos))
      expect(CATALOGO_DE_TEXTOS).toHaveProperty([clave]);
    const modelo = readFileSync("apps/web/ui/plantillas/sitio/modelo-de-sitio.ts", "utf8");
    const usadas = [...modelo.matchAll(/"((?:sitio|portal|catalogo)\.[a-z_.]+)"/g)].map(
      (m) => m[1],
    );
    for (const clave of usadas) expect(Object.keys(ficha.textos), clave).toContain(clave);
  });
});
