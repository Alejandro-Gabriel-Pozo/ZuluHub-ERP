import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REGISTRO_DE_DATOS } from "../../src/capacidades/datos/registro";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { FICHA_DE_EMITIR_Y_ANULAR } from "../../src/capacidades/pantallas/ficha-de-emitir-y-anular-comprobantes";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de «Emitir factura», «Emitir desde una venta» y «Anular» no se desfasa de las pantallas: sus archivos y páginas existen, cada texto que esas
 * pantallas resuelven está declarado con usos y fuente (nada sin declarar, nada declarado que no se use), las acciones existen en el módulo de
 * facturación y cada campo nombra un dato del registro (o dice que está pendiente). Previene: un texto, un botón o un campo nuevo en estas pantallas que
 * entra sin que la ficha lo note, o una fuente que se pierde.
 */
const ficha = FICHA_DE_EMITIR_Y_ANULAR;
const textos = ficha.textos as Readonly<
  Record<string, { usos: readonly string[]; fuente: { decidio: string; donde: string } }>
>;

/** Las claves de texto que aparecen escritas en los archivos de la ficha (la misma forma que usa el catálogo). */
function clavesUsadas(): Set<string> {
  const claves = new Set<string>();
  for (const archivo of ficha.archivos) {
    const contenido = readFileSync(archivo, "utf8");
    for (const m of contenido.matchAll(/"((?:fiscal|error|estado|conexion)\.[a-z0-9_.]+)"/g)) {
      const clave = m[1];
      if (clave !== undefined && clave in CATALOGO_DE_TEXTOS) claves.add(clave);
    }
  }
  return claves;
}

describe("ficha de «Emitir factura», «Emitir desde una venta» y «Anular»", () => {
  const acciones = Object.keys(CATALOGO_DE_MODULOS.facturacion.acciones);

  it("sus archivos existen y cada ruta tiene su página entre ellos", () => {
    for (const archivo of ficha.archivos) expect(existsSync(archivo), archivo).toBe(true);
    for (const ruta of ficha.rutas) {
      const pagina = `apps/web/app/s/app/(operacion)${ruta}/page.tsx`;
      expect(ficha.archivos as readonly string[], ruta).toContain(pagina);
    }
    expect(Object.keys(ficha.accesos).sort()).toEqual([...ficha.rutas].sort());
  });

  it("todo texto que las pantallas escriben está declarado, y todo lo declarado existe en el catálogo y se usa", () => {
    const usadas = clavesUsadas();
    const declaradas = new Set(Object.keys(textos));
    expect([...usadas].filter((c) => !declaradas.has(c)).sort()).toEqual([]);
    expect([...declaradas].filter((c) => !usadas.has(c)).sort()).toEqual([]);
    for (const [clave, t] of Object.entries(textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS), clave).toContain(clave);
      expect(t.usos.length, clave).toBeGreaterThan(0);
      for (const uso of t.usos) expect(existsSync(uso), `${clave}: ${uso}`).toBe(true);
      expect(t.fuente.decidio, clave).toMatch(/dueño/);
      expect(t.fuente.donde, clave).toMatch(/Pedernal-docs/);
    }
  });

  it("los textos de botones, campos y estados están declarados", () => {
    const claves = [
      ...ficha.botones.map((b) => b.texto),
      ...ficha.campos.map((c) => c.rotulo),
      ...Object.values(ficha.estados).filter((e) => e !== "DEL_SERVIDOR"),
    ];
    for (const clave of claves) expect(Object.keys(textos), clave).toContain(clave);
  });

  it("las acciones de sus botones y de sus accesos existen en el módulo de facturación", () => {
    for (const b of ficha.botones) {
      if ("envia" in b.hace) expect(acciones, b.id).toContain(b.hace.envia);
    }
    for (const accion of Object.values(ficha.accesos)) expect(acciones).toContain(accion);
  });

  it("cada campo nombra un dato del registro, o declara que está pendiente; y el dato lo usa la pantalla", () => {
    for (const campo of ficha.campos) {
      if (campo.dato === "pendiente" || campo.dato.startsWith("sin-dato")) continue;
      expect(Object.keys(REGISTRO_DE_DATOS), campo.id).toContain(campo.dato);
      const usado = ficha.archivos.some((a) =>
        readFileSync(a, "utf8").includes(`dato="${campo.dato}"`),
      );
      expect(usado, `${campo.ruta} ${campo.id}`).toBe(true);
    }
  });

  it("«Venta N.º …» sigue marcado como por aprobar: la ficha no lo da por aprobado", () => {
    expect(textos["fiscal.pantalla.emitir_venta_numero"]?.fuente.decidio).toMatch(/POR APROBAR/);
  });
});
