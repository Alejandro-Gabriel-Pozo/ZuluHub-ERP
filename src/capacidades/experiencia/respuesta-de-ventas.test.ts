import { describe, expect, it } from "vitest";
import { CATALOGO_DE_TEXTOS } from "../vocabulario/catalogo";
import { CODIGOS_PUBLICOS, errorDeCodigo } from "./respuesta";
import { CLAVES_DE_ERRORES_DE_VENTAS } from "./respuesta-de-ventas";

/**
 * Los códigos públicos de ventas: el genérico aprobado (30/10/2026, «Interfaz sobria») y «Primero acreditá la factura…» (DDD:171 c). Previene: que un código de ventas salga con el texto de otro, sin texto, o que alguien sume
 * un texto específico sin que el dueño lo haya aprobado (la lista exacta falla).
 */
describe("códigos públicos de ventas", () => {
  it("son exactamente estos, con su texto exacto", () => {
    expect(CLAVES_DE_ERRORES_DE_VENTAS).toEqual({
      VENTAS_ACCION_NO_PERMITIDA: "ventas.error.accion_no_permitida",
      VENTAS_TICKET_CON_FACTURA_VIGENTE: "ventas.error.ticket_con_factura_vigente",
      VENTAS_TICKET_CON_NOTA_PARCIAL: "ventas.error.ticket_con_nota_parcial",
      VENTAS_VENTA_A_CERO_A_CUENTA: "ventas.error.venta_a_cero_a_cuenta",
      VENTAS_CAJA_CERRADA: "ventas.error.caja_cerrada",
      VENTAS_CAJA_EN_CIERRE: "ventas.error.caja_en_cierre",
      VENTAS_TICKET_YA_ANULADO: "ventas.error.ticket_ya_anulado",
      VENTAS_TICKET_EN_FACTURA_CARGADA: "ventas.error.ticket_en_factura",
      VENTAS_VENTA_CON_PAGOS_EN_CUENTA: "ventas.error.venta_con_pagos_en_cuenta",
      VENTAS_DEUDA_CAMBIO: "ventas.error.deuda_cambio",
      VENTAS_VENTA_COMPENSADA: "ventas.error.venta_compensada",
      VENTAS_COBRO_EN_FACTURA_CARGADA: "ventas.error.cobro_en_factura_cargada",
    });
    // Nombra el permiso con el mismo nombre que se ve en «Roles».
    expect(CATALOGO_DE_TEXTOS["ventas.error.venta_compensada"].porDefecto).toContain(
      `con el permiso «${CATALOGO_DE_TEXTOS["roles.accion.cuenta_corriente.compensar"].porDefecto}»`,
    );
    expect(CATALOGO_DE_TEXTOS["ventas.error.deuda_cambio"].porDefecto).toBe(
      "Esa deuda cambió. Revisá y volvé a cobrar.",
    );
    // Motivos corregibles (DEC-PAN-122): el texto aprobado por el dueño el 05/12/2026.
    expect(CATALOGO_DE_TEXTOS["ventas.error.caja_cerrada"].porDefecto).toBe(
      "Hay que abrir la caja para cobrar.",
    );
    expect(CATALOGO_DE_TEXTOS["ventas.error.caja_en_cierre"].porDefecto).toBe(
      "La caja está en cierre. Cancelá el cierre para seguir vendiendo.",
    );
    expect(CATALOGO_DE_TEXTOS["ventas.error.ticket_ya_anulado"].porDefecto).toBe(
      "Ese ticket ya está anulado.",
    );
    expect(CATALOGO_DE_TEXTOS["ventas.error.venta_a_cero_a_cuenta"].porDefecto).toBe(
      "No se puede cargar a cuenta una venta de $0.",
    );
    expect(CATALOGO_DE_TEXTOS["ventas.error.ticket_con_factura_vigente"].porDefecto).toBe(
      "Primero acreditá la factura con una nota de crédito",
    );
    expect(CATALOGO_DE_TEXTOS["ventas.error.accion_no_permitida"].porDefecto).toBe(
      "Esta acción no está permitida",
    );
  });

  it("el de la factura vigente está en la tabla pública como aviso con su clave", () => {
    expect(errorDeCodigo("VENTAS_TICKET_CON_FACTURA_VIGENTE")).toEqual({
      codigo: "VENTAS_TICKET_CON_FACTURA_VIGENTE",
      clave: "ventas.error.ticket_con_factura_vigente",
      presentacion: "AVISO",
    });
  });

  it("el genérico está en la tabla pública como aviso de estado 422 y con su clave", () => {
    expect(CODIGOS_PUBLICOS.VENTAS_ACCION_NO_PERMITIDA).toEqual({
      clave: "ventas.error.accion_no_permitida",
      presentacion: "AVISO",
      estadoHttp: 422,
    });
    expect(errorDeCodigo("VENTAS_ACCION_NO_PERMITIDA")).toEqual({
      codigo: "VENTAS_ACCION_NO_PERMITIDA",
      clave: "ventas.error.accion_no_permitida",
      presentacion: "AVISO",
    });
  });
});
