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
      VENTAS_DEVOLUCION_PREVIA_POR_OTRO_MEDIO: "ventas.error.devolucion_previa_por_otro_medio",
      VENTAS_TICKET_EN_FACTURA_CARGADA: "ventas.error.ticket_en_factura",
      VENTAS_VENTA_CON_PAGOS_EN_CUENTA: "ventas.error.venta_con_pagos_en_cuenta",
      VENTAS_HABITACION_SIN_CONSUMOS: "ventas.habitacion.sin_consumos",
      VENTAS_HABITACION_YA_SALIO: "ventas.error.habitacion_ya_salio",
      // Los filtros del informe de anulaciones: las tres fechas reusan textos del listado; los dos avisos, DEC-PAN-146.
      VENTAS_FECHA_DESDE_INVALIDA: "fiscal.pantalla.listado_error_fecha_desde_no_existe",
      VENTAS_FECHA_HASTA_INVALIDA: "fiscal.pantalla.listado_error_fecha_hasta_no_existe",
      VENTAS_PERIODO_INVERTIDO: "fiscal.pantalla.listado_error_fechas_invertidas",
      VENTAS_PERIODO_DEMASIADO_LARGO: "ventas.anulaciones.periodo_largo",
      VENTAS_DEMASIADAS_ANULACIONES: "ventas.anulaciones.demasiadas",
      VENTAS_DEMASIADAS_CORTESIAS: "ventas.cortesias.demasiadas",
      VENTAS_DEUDA_CAMBIO: "ventas.error.deuda_cambio",
      VENTAS_VENTA_COMPENSADA: "ventas.error.venta_compensada",
      VENTAS_COMPENSAR_SIN_FACTURA: "ventas.error.compensar_sin_factura",
      VENTAS_COMPENSAR_SIN_AUTORIZAR: "ventas.error.compensar_sin_autorizar",
      VENTAS_COMPENSAR_FACTURA_RECHAZADA: "ventas.error.compensar_factura_rechazada",
      VENTAS_COMPENSAR_FACTURA_ANULADA: "ventas.error.compensar_factura_anulada",
      VENTAS_FACTURAR_SIN_COBRAR_SIN_PERMISO: "ventas.error.facturar_sin_cobrar_sin_permiso",
      VENTAS_TICKET_NO_FACTURABLE: "ventas.error.ticket_no_facturable",
      VENTAS_TICKET_CON_DEVOLUCION: "ventas.error.ticket_con_devolucion",
      VENTAS_TICKET_CON_DEVOLUCION_SIN_PERMISO: "ventas.error.ticket_con_devolucion_sin_permiso",
      VENTAS_REVISION_SIN_MAS_CAMBIOS: "para_revisar.sin_mas_cambios",
      VENTAS_COBRO_EN_FACTURA_CARGADA: "ventas.error.cobro_en_factura_cargada",
      VENTAS_SIN_PERMISO_DE_CORTESIA: "error.sin_permiso_con_nombre",
      VENTAS_CUENTA_MOSTRADA_CON_IMPORTE: "ventas.error.cuenta_mostrada_con_importe",
      VENTAS_SUPERA_EL_LIMITE: "cuenta_corriente.vender.supera_el_limite",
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
    expect(CATALOGO_DE_TEXTOS["ventas.error.devolucion_previa_por_otro_medio"].porDefecto).toBe(
      "Ya se devolvió una parte por otro medio. Devolvé el resto con «Devolver», en la ficha del ticket, y después anulalo.",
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
    expect(
      CATALOGO_DE_TEXTOS["fiscal.pantalla.listado_error_fecha_desde_no_existe"].porDefecto,
    ).toBe("La fecha «desde» no existe.");
    expect(
      CATALOGO_DE_TEXTOS["fiscal.pantalla.listado_error_fecha_hasta_no_existe"].porDefecto,
    ).toBe("La fecha «hasta» no existe.");
    expect(CATALOGO_DE_TEXTOS["fiscal.pantalla.listado_error_fechas_invertidas"].porDefecto).toBe(
      "La fecha «desde» es posterior a «hasta».",
    );
    expect(CATALOGO_DE_TEXTOS["ventas.anulaciones.periodo_largo"].porDefecto).toBe(
      "El período puede tener hasta 92 días.",
    );
    expect(CATALOGO_DE_TEXTOS["ventas.anulaciones.demasiadas"].porDefecto).toBe(
      "Hay demasiadas anulaciones en este período. Elegí menos días.",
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
