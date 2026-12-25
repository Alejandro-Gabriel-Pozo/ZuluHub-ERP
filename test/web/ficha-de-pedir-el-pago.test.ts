import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import {
  FICHA_DE_PEDIR_EL_PAGO,
  type FichaDePedirElPago,
} from "../../src/capacidades/pantallas/ficha-de-pedir-el-pago";
import { PERMISOS_DE_COMPRAS } from "../../src/capacidades/permisos/permisos-de-compras";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/** La ficha de «Pedir el pago» no se desfasa: sus archivos existen, sus textos están en el catálogo y la acción es la de gerente y administrador. */
const FICHA: FichaDePedirElPago = FICHA_DE_PEDIR_EL_PAGO;

describe("ficha de «Pedir el pago de facturas a Administración»", () => {
  it("sus archivos existen", () => {
    for (const archivo of FICHA.archivos) expect(() => readFileSync(archivo)).not.toThrow();
  });

  it("todo texto está declarado con usos y fuente y cada clave existe", () => {
    const claves = [FICHA.titulo, ...FICHA.botones.map((b) => b.texto)];
    for (const clave of claves) expect(Object.keys(FICHA.textos)).toContain(clave);
    for (const [clave, t] of Object.entries(FICHA.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio).toMatch(/dueño/);
      expect(t.fuente.donde).toMatch(/Pedernal-docs/);
    }
  });

  it("enviar pide `pedidos_de_pago.enviar`, que es de gerente y administrador (DEC-COM-198)", () => {
    const todas = Object.values(CATALOGO_DE_MODULOS).flatMap((m) => Object.keys(m.acciones));
    expect(todas).toContain(FICHA.acceso);
    expect(FICHA.acceso).toBe("pedidos_de_pago.enviar");
    expect(PERMISOS_DE_COMPRAS["pedidos_de_pago.enviar"]).toEqual(["GERENTE", "ADMINISTRADOR"]);
  });
});
