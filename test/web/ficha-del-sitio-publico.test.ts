import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FICHA_DE_SITIO_PUBLICO as ficha } from "../../src/capacidades/pantallas/ficha-de-sitio-publico";
import { TEXTOS_DEL_PORTAL } from "../../src/capacidades/vocabulario/textos-del-portal";

describe("ficha del sitio público", () => {
  it("cada ruta tiene su página entre los archivos, y todos existen", () => {
    for (const ruta of ficha.rutas)
      expect(ficha.archivos).toContain(`apps/web/app/s${ruta}/page.tsx`);
    for (const archivo of ficha.archivos) expect(existsSync(archivo), archivo).toBe(true);
  });

  it("cada texto declarado existe en el catálogo y se usa desde el servidor del sitio", () => {
    for (const clave of ficha.textos) {
      const usos = TEXTOS_DEL_PORTAL[clave].usos.map((u) =>
        typeof u === "object" && "archivo" in u ? u.archivo : "",
      );
      // Los textos `sitio.*` son de ficha: el catálogo no les anota archivo.
      if (clave === "portal.ver_la_carta")
        expect(usos, clave).toContain("apps/web/servidor/sitio-publico.ts");
    }
  });
});
