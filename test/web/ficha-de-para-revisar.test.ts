import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILAS_DEL_MENU } from "../../apps/web/ui/navegacion/menu";
import { RUTA_DE_PARA_REVISAR } from "../../apps/web/ui/plantillas/para-revisar/ruta-de-para-revisar";
import {
  FICHA_DE_PARA_REVISAR,
  type FichaDeParaRevisar,
} from "../../src/capacidades/pantallas/ficha-de-para-revisar";
import { PERMISOS_DE_ADMINISTRACION } from "../../src/capacidades/permisos/permisos-de-administracion";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/** La ficha de «Para revisar» no se desfasa: sus archivos existen, sus textos están en el catálogo, solo envía marcar y la fila del menú coincide. */
const FICHA: FichaDeParaRevisar = FICHA_DE_PARA_REVISAR;

describe("ficha de la pantalla «Para revisar»", () => {
  it("sus archivos existen", () => {
    for (const archivo of FICHA.archivos) expect(() => readFileSync(archivo)).not.toThrow();
  });

  it("todo texto está declarado con usos y fuente, y cada clave existe en el catálogo", () => {
    const claves = [
      FICHA.titulo,
      ...FICHA.botones.map((b) => b.texto),
      ...Object.values(FICHA.estados).filter((c) => c !== "ventas.error.accion_no_permitida"),
    ];
    for (const clave of claves) expect(Object.keys(FICHA.textos)).toContain(clave);
    for (const [clave, t] of Object.entries(FICHA.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
    }
    const propios = Object.keys(CATALOGO_DE_TEXTOS).filter((c) => c.startsWith("para_revisar."));
    for (const clave of propios) expect(Object.keys(FICHA.textos)).toContain(clave);
  });

  it("lo único que envía es marcar y desmarcar; de fábrica, gerente y administrador", () => {
    expect(FICHA.botones.flatMap((b) => ("envia" in b.hace ? [b.hace.envia] : []))).toEqual([
      "para_revisar.marcar",
      "para_revisar.marcar",
    ]);
    expect(PERMISOS_DE_ADMINISTRACION["para_revisar.marcar"]).toEqual(["GERENTE", "ADMINISTRADOR"]);
    expect(PERMISOS_DE_ADMINISTRACION["para_revisar.ver"]).toEqual(["GERENTE", "ADMINISTRADOR"]);
  });

  it("la ruta es la de la aplicación y la fila del menú coincide con la ficha", () => {
    expect(FICHA.rutas).toEqual([RUTA_DE_PARA_REVISAR]);
    expect(FILAS_DEL_MENU.find((f) => f.clave === "para-revisar")).toMatchObject({
      accion: FICHA.acceso,
      etiqueta: FICHA.titulo,
      href: RUTA_DE_PARA_REVISAR,
    });
  });
});
