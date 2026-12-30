import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILAS_DEL_MENU } from "../../apps/web/ui/navegacion/menu";
import {
  RUTA_DE_GASTOS,
  RUTA_DE_NUEVO_GASTO,
} from "../../apps/web/ui/plantillas/compras/rutas-de-compras";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_COMPRAS } from "../../src/capacidades/permisos/permisos-de-compras";
import {
  FICHA_DE_GASTOS,
  type FichaDeGastos,
} from "../../src/capacidades/pantallas/ficha-de-gastos";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de las pantallas de «Gastos» no se desfasa de la realidad: sus archivos existen, sus textos están en el catálogo con usos y fuente, los del inventario son los aceptados tal cual (y los dos pendientes
 * están marcados como tales), las acciones de sus botones existen en el módulo y la fila del menú coincide (acceso, rótulo, ruta y módulo). Previene: un botón o un texto que nadie aprobó y una ruta o una fila de
 * menú que se mueve sin que la ficha lo note.
 */
const FICHA: FichaDeGastos = FICHA_DE_GASTOS;

describe("ficha de las pantallas de «Gastos»", () => {
  it("sus archivos existen", () => {
    for (const archivo of FICHA.archivos) expect(() => readFileSync(archivo)).not.toThrow();
  });

  it("todo texto está declarado con usos y fuente, y cada clave existe en el catálogo", () => {
    const claves = [FICHA.titulo, ...FICHA.botones.map((b) => b.texto)];
    for (const clave of claves) expect(Object.keys(FICHA.textos)).toContain(clave);
    for (const [clave, t] of Object.entries(FICHA.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio).toMatch(/dueño/);
      expect(t.fuente.donde).toMatch(/Pedernal-docs/);
    }
  });

  it("los textos del inventario son los aceptados tal cual y los dos pendientes del orquestador están marcados", () => {
    const texto = (clave: keyof typeof CATALOGO_DE_TEXTOS) => CATALOGO_DE_TEXTOS[clave].porDefecto;
    expect(texto("compras.gasto.titulo_lista")).toBe("Gastos");
    expect(texto("compras.gasto.nuevo")).toBe("Nuevo gasto");
    expect(texto("compras.gasto.rubro")).toBe("Rubro");
    expect(texto("compras.gasto.porcentaje")).toBe("Porcentaje");
    expect(texto("compras.gasto.sin_sucursal")).toBe("Sin sucursal (administración central)");
    expect(texto("compras.gasto.periodo")).toBe("Período");
    expect(texto("compras.gasto.a_pagar")).toBe("A pagar");
    expect(texto("compras.gasto.aviso_repetido")).toBe(
      "Ya hay un gasto del mismo proveedor por el mismo importe en los últimos 7 días",
    );
    // GS-3: el aviso lo aprobó el dueño (DEC-COM-035) y los otros cuatro el orquestador (DEC-COM-036).
    expect(texto("compras.gasto.ajustar_imputacion")).toBe("Ajustar imputación");
    expect(texto("compras.gasto.motivo_del_ajuste")).toBe("Motivo del ajuste");
    expect(texto("compras.gasto.ajuste_no_cambia_deuda")).toBe(
      "El ajuste no cambia el cargo, el IVA ni lo que se le debe al proveedor por sucursal",
    );
    expect(texto("compras.gasto.historial_de_imputacion")).toBe("Historial de imputación");
    expect(texto("compras.gasto.aviso_salida_de_caja")).toBe(
      "Hay una salida de caja por el mismo importe en esta sucursal en los últimos 15 días",
    );
    expect(texto("compras.salida.marcar_con_factura")).toBe("Esa salida ya tiene factura");
    expect(texto("compras.gasto.imputacion_cambio")).toBe(
      "La imputación cambió mientras la mirabas; revisá la vigente",
    );
    const propios = Object.keys(CATALOGO_DE_TEXTOS).filter((c) => c.startsWith("compras.gasto."));
    expect(propios.sort()).toEqual([
      "compras.gasto.a_pagar",
      "compras.gasto.agregar_rubro",
      "compras.gasto.ajustar_imputacion",
      "compras.gasto.ajuste_no_cambia_deuda",
      "compras.gasto.aviso_periodo_del_gasto",
      "compras.gasto.aviso_repetido",
      "compras.gasto.aviso_salida_de_caja",
      "compras.gasto.historial_de_imputacion",
      "compras.gasto.imputacion_cambio",
      "compras.gasto.motivo_del_ajuste",
      "compras.gasto.neto_a_repartir",
      "compras.gasto.nuevo",
      "compras.gasto.periodo",
      "compras.gasto.periodo_del_gasto",
      "compras.gasto.porcentaje",
      "compras.gasto.repartir_por",
      "compras.gasto.rubro",
      "compras.gasto.rubro_sin_importe",
      "compras.gasto.sin_sucursal",
      "compras.gasto.suma_de_porcentajes",
      "compras.gasto.titulo_lista",
    ]);
    for (const clave of propios) {
      const decision = [
        "compras.gasto.repartir_por",
        "compras.gasto.neto_a_repartir",
        "compras.gasto.rubro_sin_importe",
      ].includes(clave)
        ? "DEC-COM-296"
        : clave === "compras.gasto.agregar_rubro" || clave === "compras.gasto.suma_de_porcentajes"
          ? "DEC-COM-029"
          : clave === "compras.gasto.aviso_salida_de_caja"
            ? "DEC-COM-067"
            : clave === "compras.gasto.ajuste_no_cambia_deuda"
              ? "DEC-COM-035"
              : [
                    "compras.gasto.ajustar_imputacion",
                    "compras.gasto.motivo_del_ajuste",
                    "compras.gasto.historial_de_imputacion",
                    "compras.gasto.imputacion_cambio",
                  ].includes(clave)
                ? "DEC-COM-036"
                : clave === "compras.gasto.periodo_del_gasto" ||
                    clave === "compras.gasto.aviso_periodo_del_gasto"
                  ? "DEC-COM-280"
                  : "DEC-COM-028";
      expect(CATALOGO_DE_TEXTOS[clave as keyof typeof CATALOGO_DE_TEXTOS]).toMatchObject({
        fuente: { decision },
      });
    }
  });

  it("su botón de guardar envía `gastos.registrar` (de gerente y administrador) y sin permiso ninguno de los botones se dibuja", () => {
    expect(FICHA.botones.map((b) => [b.id, b.hace, b.sinPermiso])).toEqual([
      ["nuevo-gasto", { navega: RUTA_DE_NUEVO_GASTO }, "AUSENTE"],
      ["guardar-gasto", { envia: "gastos.registrar" }, "AUSENTE"],
      ["agregar-rubro", { local: expect.any(String) as string }, "AUSENTE"],
      ["ajustar-imputacion", { navega: "/compras/gastos/[id]/ajustar" }, "AUSENTE"],
      ["guardar-ajuste", { envia: "gastos.ajustar_imputacion" }, "AUSENTE"],
      ["anular-gasto", { envia: "gastos.anular" }, "AUSENTE"],
      ["marcar-salida-con-factura", { envia: "gastos.registrar" }, "AUSENTE"],
      ["anular-marca-de-salida", { envia: "gastos.anular" }, "AUSENTE"],
    ]);
    const todas = Object.values(CATALOGO_DE_MODULOS).flatMap((m) => Object.keys(m.acciones));
    expect(todas).toContain("gastos.ver");
    expect(todas).toContain("gastos.registrar");
    expect(PERMISOS_DE_COMPRAS["gastos.ver"]).toEqual(["GERENTE", "ADMINISTRADOR"]);
    expect(PERMISOS_DE_COMPRAS["gastos.registrar"]).toEqual(["GERENTE", "ADMINISTRADOR"]);
    expect(PERMISOS_DE_COMPRAS["gastos.ajustar_imputacion"]).toEqual(["GERENTE", "ADMINISTRADOR"]);
    expect(PERMISOS_DE_COMPRAS["gastos.anular"]).toEqual(["GERENTE", "ADMINISTRADOR"]);
  });

  it("los dos estados de error son el mensaje genérico", () => {
    expect(FICHA.estados).toEqual({ ERROR: "GENERICO", SIN_PERMISO: "GENERICO" });
  });

  it("la fila del menú coincide con la ficha", () => {
    const fila = FILAS_DEL_MENU.find((f) => f.clave === "gastos");
    expect(fila).toBeDefined();
    expect(fila).toMatchObject({
      area: "compras",
      modulo: "compras",
      accion: FICHA.acceso,
      etiqueta: FICHA.titulo,
      href: RUTA_DE_GASTOS,
    });
    expect(FICHA.rutas[0]).toBe(RUTA_DE_GASTOS);
  });
});
