import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILAS_DEL_MENU } from "../../apps/web/ui/navegacion/menu";
import { RUTA_DE_CORTESIAS_DE_VENTAS } from "../../apps/web/ui/plantillas/venta/rutas-de-venta";
import type { FichaDeAnulaciones } from "../../src/capacidades/pantallas/ficha-de-anulaciones";
import { FICHA_DE_CORTESIAS_DE_VENTAS } from "../../src/capacidades/pantallas/ficha-de-cortesias-de-ventas";
import { PERMISOS_DE_VENTAS } from "../../src/capacidades/permisos/permisos-de-ventas";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

const FICHA: FichaDeAnulaciones = FICHA_DE_CORTESIAS_DE_VENTAS;

describe("ficha de «Cortesías» de ventas", () => {
  it("sus archivos existen y cada texto está en la ficha y en el catálogo", () => {
    for (const archivo of FICHA.archivos) expect(() => readFileSync(archivo)).not.toThrow();
    const usadas = [
      FICHA.titulo,
      ...FICHA.botones.map((b) => b.texto),
      ...Object.values(FICHA.estados),
    ];
    for (const clave of usadas) expect(Object.keys(FICHA.textos)).toContain(clave);
    for (const clave of Object.keys(FICHA.textos))
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
  });

  it("es solo lectura, la ve quien da cortesías y la fila del menú coincide", () => {
    for (const b of FICHA.botones) expect("navega" in b.hace).toBe(true);
    expect(PERMISOS_DE_VENTAS["informe_de_cortesias.ver"]).toEqual(["GERENTE", "ADMINISTRADOR"]);
    expect(FICHA.rutas).toEqual([RUTA_DE_CORTESIAS_DE_VENTAS]);
    expect(FILAS_DEL_MENU.find((f) => f.clave === "cortesias-de-ventas")).toMatchObject({
      area: "ventas",
      modulo: "ventas",
      accion: FICHA.acceso,
      etiqueta: FICHA.titulo,
      href: RUTA_DE_CORTESIAS_DE_VENTAS,
    });
  });
});
