import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_COMPRAS } from "../../src/capacidades/permisos/permisos-de-compras";
import {
  FICHA_DE_SALDOS_DE_PROVEEDORES_DE_COMPRAS,
  type FichaDeSaldosDeProveedoresDeCompras,
} from "../../src/capacidades/pantallas/ficha-de-saldos-de-proveedores-de-compras";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de los saldos de proveedores (Compras CP-5b) no se desfasa de la realidad: sus archivos existen, todo texto que la pantalla resuelve está declarado con usos y fuente de dueño y existe en el catálogo, la acción de cada
 * botón existe en el módulo y es de gerente y administrador (el operador no ve nada). Previene: un botón o un texto que nadie aprobó, y un permiso que se mueve sin que la ficha lo note.
 */
const FICHA: FichaDeSaldosDeProveedoresDeCompras = FICHA_DE_SALDOS_DE_PROVEEDORES_DE_COMPRAS;

describe("ficha de los saldos de proveedores de compras", () => {
  it("sus archivos existen", () => {
    for (const archivo of FICHA.archivos) expect(() => readFileSync(archivo)).not.toThrow();
  });

  it("todo texto declarado existe en el catálogo con usos y fuente de dueño, y todo botón tiene el suyo", () => {
    for (const b of FICHA.botones) expect(Object.keys(FICHA.textos)).toContain(b.texto);
    for (const [clave, t] of Object.entries(FICHA.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio).toMatch(/dueño/);
      expect(t.fuente.donde).toMatch(/Pedernal-docs/);
    }
  });

  it("todo texto que resuelve la pantalla está declarado en la ficha (ninguno se cuela sin declarar)", () => {
    const fuente = readFileSync(
      "apps/web/ui/plantillas/compras/cuenta/textos-de-saldos.ts",
      "utf8",
    );
    const claves = [...fuente.matchAll(/texto\(\{\}, "([^"]+)"\)/g)].map((m) => m[1] ?? "");
    expect(claves.length).toBe(18);
    for (const clave of claves) expect(Object.keys(FICHA.textos)).toContain(clave);
  });

  it("los diez textos de CP-5 son los aprobados por el dueño, con «Debemos más/menos» en dos claves", () => {
    const aprobados: Readonly<Record<string, string>> = {
      "compras.cuenta.proveedores_con_saldo": "Proveedores con saldo",
      "compras.cuenta.saldo": "Saldo",
      "compras.cuenta.debemos": "Debemos",
      "compras.cuenta.estado_de_cuenta": "Estado de cuenta",
      "compras.cuenta.facturas_a_pagar": "Facturas a pagar",
      "compras.cuenta.vencida": "vencida",
      "compras.cuenta.ajustar_saldo": "Ajustar saldo",
      "compras.cuenta.registrar_ajuste": "Registrar ajuste",
      "compras.cuenta.debemos_mas": "Debemos más",
      "compras.cuenta.debemos_menos": "Debemos menos",
    };
    for (const [clave, valor] of Object.entries(aprobados)) {
      expect(
        (CATALOGO_DE_TEXTOS as Readonly<Record<string, { porDefecto: string }>>)[clave],
      ).toMatchObject({
        porDefecto: valor,
      });
    }
    expect(Object.keys(CATALOGO_DE_TEXTOS)).not.toContain("compras.cuenta.debemos_variacion");
  });

  it("las acciones de sus botones existen en el módulo y son de gerente y administrador (el operador no ve nada)", () => {
    const todas = Object.values(CATALOGO_DE_MODULOS).flatMap((m) => Object.keys(m.acciones));
    for (const accion of FICHA.acciones) expect(todas).toContain(accion);
    for (const b of FICHA.botones) {
      expect(b.sinPermiso).toBe("AUSENTE");
      if ("envia" in b.hace) expect(FICHA.acciones).toContain(b.hace.envia);
    }
    expect(PERMISOS_DE_COMPRAS["comprobantes_de_proveedor.pagar"]).toEqual([
      "GERENTE",
      "ADMINISTRADOR",
    ]);
    expect(PERMISOS_DE_COMPRAS["cuenta_de_proveedor.ajustar"]).toEqual([
      "GERENTE",
      "ADMINISTRADOR",
    ]);
  });

  it("los dos textos del reintegro son los aprobados por el dueño el 04/12/2026 (y «Reintegro» suelto no existe)", () => {
    const catalogo = CATALOGO_DE_TEXTOS as Readonly<Record<string, { porDefecto: string }>>;
    expect(catalogo["compras.cuenta.recuperar_saldo_a_favor"]?.porDefecto).toBe(
      "Recuperar saldo a favor",
    );
    expect(catalogo["compras.cuenta.registrar_reintegro"]?.porDefecto).toBe("Registrar reintegro");
    expect(Object.values(catalogo).some((t) => t.porDefecto === "Reintegro")).toBe(false);
    for (const clave of [
      "compras.cuenta.recuperar_saldo_a_favor",
      "compras.cuenta.registrar_reintegro",
    ] as const) {
      expect(FICHA.textos[clave]?.fuente.decidio).toMatch(/DEC-COM-116/);
    }
  });

  it("recuperar un saldo pide la acción de pagar y anular un reintegro, la de anular pagos (las dos, de gerente y administrador)", () => {
    const envia = (id: string) => {
      const b = FICHA.botones.find((x) => x.id === id);
      return b !== undefined && "envia" in b.hace ? b.hace.envia : null;
    };
    expect(envia("registrar-reintegro")).toBe("comprobantes_de_proveedor.pagar");
    expect(envia("enviar-anulacion-de-reintegro")).toBe("comprobantes_de_proveedor.anular_pago");
    expect(PERMISOS_DE_COMPRAS["comprobantes_de_proveedor.anular_pago"]).toEqual([
      "GERENTE",
      "ADMINISTRADOR",
    ]);
  });

  it("ajustar y anular un ajuste piden la acción de ajustar, no la de pagar", () => {
    const envia = (id: string) => {
      const b = FICHA.botones.find((x) => x.id === id);
      return b !== undefined && "envia" in b.hace ? b.hace.envia : null;
    };
    expect(envia("registrar-ajuste")).toBe("cuenta_de_proveedor.ajustar");
    expect(envia("enviar-anulacion-de-ajuste")).toBe("cuenta_de_proveedor.ajustar");
  });

  it("los dos estados de error son el mensaje genérico", () => {
    expect(FICHA.estados).toEqual({ ERROR: "GENERICO", SIN_PERMISO: "GENERICO" });
  });
});
