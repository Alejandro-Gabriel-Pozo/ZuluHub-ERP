import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { FICHA_DE_COMPENSAR } from "../../src/capacidades/pantallas/ficha-de-compensar";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de «Compensar cuentas» no se desfasa: sus archivos existen, cada texto propio está en el catálogo con usos y fuente, las acciones de sus botones existen, los reutilizados existen y todo texto
 * `cuenta_corriente.compensar.*` que cita el código de la pantalla está declarado. Previene: un texto, un botón o un archivo que nadie declaró.
 */
const claves = (texto: string): string[] => [
  ...new Set(
    texto.match(/"cuenta_corriente\.compensar\.[a-z_.]+"/g)?.map((c) => c.slice(1, -1)) ?? [],
  ),
];

describe("ficha de la pantalla «Compensar cuentas»", () => {
  it("sus archivos existen", () => {
    for (const archivo of FICHA_DE_COMPENSAR.archivos) {
      expect(() => readFileSync(archivo), archivo).not.toThrow();
    }
  });

  it("cada texto propio está en el catálogo con usos y fuente (DEC-CCL-024), y los reutilizados existen", () => {
    expect(Object.keys(FICHA_DE_COMPENSAR.textos)).toContain(FICHA_DE_COMPENSAR.titulo);
    for (const [clave, t] of Object.entries(FICHA_DE_COMPENSAR.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS), clave).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      // Lo de facturar antes de compensar (A-78) cita las suyas.
      expect(t.fuente.donde).toMatch(/DEC-CCL-024|DEC-FIS-15[01]/);
    }
    for (const clave of FICHA_DE_COMPENSAR.reutilizados) {
      expect(Object.keys(CATALOGO_DE_TEXTOS), clave).toContain(clave);
    }
  });

  it("todo texto `cuenta_corriente.compensar.*` del catálogo está declarado y viceversa", () => {
    const delCatalogo = Object.keys(CATALOGO_DE_TEXTOS).filter((c) =>
      c.startsWith("cuenta_corriente.compensar."),
    );
    expect(Object.keys(FICHA_DE_COMPENSAR.textos).sort()).toEqual(delCatalogo.sort());
  });

  it("el código de la pantalla solo cita textos declarados", () => {
    const citados = FICHA_DE_COMPENSAR.archivos.flatMap((a) => claves(readFileSync(a, "utf8")));
    expect(citados.length).toBeGreaterThan(0);
    for (const c of citados) expect(Object.keys(FICHA_DE_COMPENSAR.textos), c).toContain(c);
  });

  it("los botones que escriben usan una acción que existe y todos los textos de botón existen", () => {
    const acciones = Object.keys(CATALOGO_DE_MODULOS.cuenta_corriente.acciones);
    expect(acciones).toContain(FICHA_DE_COMPENSAR.acceso);
    for (const b of FICHA_DE_COMPENSAR.botones) {
      expect(Object.keys(CATALOGO_DE_TEXTOS), b.id).toContain(b.texto);
      if ("envia" in b.hace) expect(acciones, b.id).toContain(b.hace.envia);
    }
  });
});
