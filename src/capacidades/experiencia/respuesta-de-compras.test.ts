import { describe, expect, it } from "vitest";
import { CATALOGO_DE_TEXTOS } from "../vocabulario/catalogo";
import { CODIGOS_PUBLICOS, clasificarError, errorDeCodigo } from "./respuesta";
import { CLAVES_DE_ERRORES_DE_COMPRAS, PARAMETROS_DE_COMPRAS } from "./respuesta-de-compras";

/**
 * Los códigos públicos de compras N1 y N2: cada uno con SU texto del catálogo (aprobado en `compra.html` y `orden.html`, 09/11/2026) y mostrado como un aviso. Previene:
 * que un código de compras salga con el texto de otro o sin texto.
 */
describe("códigos públicos de compras", () => {
  it("son exactamente estos, con su texto exacto", () => {
    expect(CLAVES_DE_ERRORES_DE_COMPRAS).toEqual({
      COMPRAS_REMITO_REPETIDO: "compras.error.remito_ya_registrado",
      COMPRAS_FACTURA_REPETIDA: "compras.error.comprobante_ya_registrado",
      COMPRAS_PUNTO_DE_VENTA_NO_DECLARADO: "compras.error.punto_de_venta_no_declarado",
      COMPRAS_CANTIDAD_INVALIDA: "compras.error.cantidad_invalida",
      COMPRAS_PRECIO_INVALIDO: "compras.error.precio_invalido",
      COMPRAS_PROVEEDOR_NO_ENCONTRADO: "compras.error.proveedor_no_encontrado",
      COMPRAS_NOTA_CON_PAGO: "compras.error.nota_con_pago",
      COMPRAS_DEVOLUCION_CON_NOTA: "compras.error.devolucion_con_nota",
      COMPRAS_RUBRO_YA_EXISTE: "compras.rubro.ya_existe",
      COMPRAS_GASTO_IMPUTACION_INVALIDA: "compras.gasto.suma_de_porcentajes",
      COMPRAS_GASTO_IMPUTACION_CAMBIO: "compras.gasto.imputacion_cambio",
      COMPRAS_RESULTADO_DEMASIADO_GRANDE: "compras.exportacion.demasiado_grande",
      COMPRAS_GASTO_RUBRO_SIN_IMPORTE: "compras.gasto.rubro_sin_importe",
      COMPRAS_AJUSTE_CON_REINTEGRO: "compras.cuenta.error_ajuste_con_reintegro",
      COMPRAS_REINTEGRO_SUPERA_EL_SALDO: "compras.cuenta.error_reintegro_supera_el_saldo",
      COMPRAS_FACTURA_NO_CORRESPONDE_AL_NIVEL: "compras.error.factura_no_corresponde_al_nivel",
      COMPRAS_CUIT_REQUERIDO: "compras.error.cuit_requerido",
      COMPRAS_CUIT_INVALIDO: "compras.error.cuit_invalido",
      COMPRAS_ALICUOTA_REQUERIDA: "compras.error.alicuota_requerida",
      COMPRAS_FACTURA_REQUERIDA: "compras.error.factura_requerida",
      COMPRAS_LINEAS_REQUERIDAS: "compras.error.lineas_requeridas",
      COMPRAS_LINEA_SIN_PRECIO: "compras.error.linea_sin_precio",
      COMPRAS_FECHA_INVALIDA: "compras.error.fecha_invalida",
      COMPRAS_LIBRO_DE_TODA_LA_EMPRESA: "compras.error.libro_de_toda_la_empresa",
      COMPRAS_MEDIOS_NO_SUMAN: "compras.error.medios_no_suman",
      COMPRAS_NADA_PARA_PAGAR: "compras.error.nada_para_pagar",
      COMPRAS_DEPOSITO_A_ELEGIR: "compras.error.deposito_a_elegir",
      COMPRAS_NIVEL_SIN_ORDEN_Y_RECEPCION: "compras.error.nivel_sin_orden_y_recepcion",
      COMPRAS_CAJA_CERRADA: "compras.error.caja_cerrada",
      COMPRAS_CAJA_EN_CIERRE: "compras.error.caja_en_cierre",
      COMPRAS_ANULAR_CON_CAJA_CERRADA: "compras.error.anular_con_caja_cerrada",
      COMPRAS_CAJA_NO_DISPONIBLE: "compras.error.caja_no_disponible",
      COMPRAS_MOTIVO_DE_CONDICION_REQUERIDO: "compras.error.motivo_de_condicion_requerido",
      COMPRAS_DIFERENCIA_SIN_CONFIRMAR: "compras.error.diferencia_a_revisar",
      COMPRAS_IVA_IMPRESO_SIN_MOTIVO: "compras.error.iva_impreso_sin_motivo",
      COMPRAS_FECHA_ANTERIOR_A_LOS_DATOS_FISCALES:
        "compras.error.fecha_anterior_a_los_datos_fiscales",
      COMPRAS_DATOS_FISCALES_SIN_CARGAR: "compras.error.datos_fiscales_sin_cargar",
      COMPRAS_CBU_INVALIDO: "compras.cuentas.cbu_invalido",
      COMPRAS_CUIT_DEL_TITULAR_INVALIDO: "compras.cuentas.cuit_del_titular_invalido",
      COMPRAS_ALIAS_INVALIDO: "compras.cuentas.alias_invalido",
      COMPRAS_CBU_CAMBIADO: "compras.cuentas.cbu_cambiado",
      COMPRAS_CBU_CON_PROBLEMA: "compras.cuentas.con_problema_bloquea",
      COMPRAS_CONTACTO_RECIEN_CAMBIADO: "compras.cuentas.contacto_bloqueado",
      COMPRAS_PAGO_EL_PEDIDO_CAMBIO: "compras.pagos.el_pedido_cambio",
      COMPRAS_ANTICIPO_EL_PEDIDO_CAMBIO: "compras.anticipos.el_pedido_cambio",
      COMPRAS_OTRO_PAGO_REGISTRADO: "compras.pagos.otro_pago_mientras_mirabas",
      COMPRAS_ANULAR_COMPRA_PAGADA: "compras.error.anular_compra_pagada",
      COMPRAS_ACCION_NO_PERMITIDA: "compras.error.sin_permiso",
    });
    const texto = (c: keyof typeof CLAVES_DE_ERRORES_DE_COMPRAS) =>
      CATALOGO_DE_TEXTOS[CLAVES_DE_ERRORES_DE_COMPRAS[c]].porDefecto;
    // Motivos corregibles (DEC-PAN-122): el texto aprobado por el dueño el 05/12/2026, fijado para que nadie lo cambie sin una decisión.
    expect(texto("COMPRAS_FACTURA_NO_CORRESPONDE_AL_NIVEL")).toBe(
      "Para cargar facturas, activá «Con factura» en el nivel de compras.",
    );
    expect(texto("COMPRAS_CUIT_REQUERIDO")).toBe(
      "Falta el CUIT del proveedor para cargar su primera factura.",
    );
    expect(texto("COMPRAS_CUIT_INVALIDO")).toBe("El CUIT no es válido.");
    expect(texto("COMPRAS_ALICUOTA_REQUERIDA")).toBe("Elegí la alícuota de IVA de cada línea.");
    expect(texto("COMPRAS_FACTURA_REQUERIDA")).toBe("Falta cargar los datos de la factura.");
    expect(texto("COMPRAS_LINEAS_REQUERIDAS")).toBe("Agregá al menos una línea.");
    expect(texto("COMPRAS_LINEA_SIN_PRECIO")).toBe("Falta el precio de una línea.");
    expect(texto("COMPRAS_FECHA_INVALIDA")).toBe("La fecha no es válida.");
    expect(texto("COMPRAS_MEDIOS_NO_SUMAN")).toBe("Los medios de pago tienen que sumar el total.");
    expect(texto("COMPRAS_NADA_PARA_PAGAR")).toBe("Esta factura no tiene saldo para pagar.");
    expect(texto("COMPRAS_DEPOSITO_A_ELEGIR")).toBe("Elegí el depósito donde entra la mercadería.");
    expect(texto("COMPRAS_NIVEL_SIN_ORDEN_Y_RECEPCION")).toBe(
      "Para usar órdenes y recepciones, activá ese nivel en el nivel de compras.",
    );
    expect(texto("COMPRAS_CAJA_CERRADA")).toBe("Hay que abrir la caja para pagar en efectivo.");
    expect(texto("COMPRAS_CAJA_EN_CIERRE")).toBe(
      "La caja está en cierre. Cancelá el cierre o pagá por otro medio.",
    );
    expect(texto("COMPRAS_CAJA_NO_DISPONIBLE")).toBe(
      "Esa caja no se puede usar para este pago. Elegí otra.",
    );
    expect(texto("COMPRAS_REMITO_REPETIDO")).toBe("Ese remito ya está cargado");
    expect(texto("COMPRAS_FACTURA_REPETIDA")).toBe("Esa factura ya está cargada");
    expect(texto("COMPRAS_PUNTO_DE_VENTA_NO_DECLARADO")).toBe("Falta declarar los puntos de venta");
    expect(texto("COMPRAS_CANTIDAD_INVALIDA")).toBe("La cantidad tiene que ser mayor que cero");
    expect(texto("COMPRAS_PRECIO_INVALIDO")).toBe("Escribí un precio válido");
    expect(texto("COMPRAS_NOTA_CON_PAGO")).toBe(
      "Primero anulá el pago: se pagó con esta nota descontada",
    );
    expect(texto("COMPRAS_RUBRO_YA_EXISTE")).toBe("Ya existe un rubro con ese nombre");
    expect(texto("COMPRAS_GASTO_IMPUTACION_INVALIDA")).toBe("Los porcentajes tienen que sumar 100");
    expect(texto("COMPRAS_GASTO_IMPUTACION_CAMBIO")).toBe(
      "La imputación cambió mientras la mirabas; revisá la vigente",
    );
    expect(texto("COMPRAS_RESULTADO_DEMASIADO_GRANDE")).toBe(
      "El resultado es demasiado grande y no se generó. Elegí un período más corto.",
    );
    expect(texto("COMPRAS_GASTO_RUBRO_SIN_IMPORTE")).toBe(
      "Cada rubro tiene que llevar algo del gasto. Revisá los porcentajes.",
    );
    expect(texto("COMPRAS_AJUSTE_CON_REINTEGRO")).toBe(
      "Este ajuste tiene un reintegro. Primero anulá el reintegro.",
    );
    expect(texto("COMPRAS_PROVEEDOR_NO_ENCONTRADO")).toBe("El proveedor ya no está disponible");
    expect(texto("COMPRAS_ACCION_NO_PERMITIDA")).toBe("Esta acción no está permitida");
    expect(texto("COMPRAS_FECHA_ANTERIOR_A_LOS_DATOS_FISCALES")).toBe(
      "La fecha es anterior al {fecha}, desde cuando rigen los datos fiscales cargados. Cambiá la fecha o pedile a un administrador que cargue los datos de ese período.",
    );
    expect(texto("COMPRAS_DATOS_FISCALES_SIN_CARGAR")).toBe(
      "La empresa todavía no tiene datos fiscales cargados. Pedile a un administrador que los cargue.",
    );
  });

  it.each(Object.entries(CLAVES_DE_ERRORES_DE_COMPRAS))(
    "%s está en la tabla pública, como aviso de estado 422 y con su clave",
    (codigo, clave) => {
      const c = codigo as keyof typeof CLAVES_DE_ERRORES_DE_COMPRAS;
      expect(CODIGOS_PUBLICOS[c]).toEqual({ clave, presentacion: "AVISO", estadoHttp: 422 });
      // Un código que exige parámetros sin ellos cierra con el genérico (por diseño); el resto sale tal cual.
      if (Object.hasOwn(PARAMETROS_DE_COMPRAS, codigo)) {
        expect(errorDeCodigo(c)).toMatchObject({ codigo: "CATALOGO_ACCION_NO_PERMITIDA" });
      } else {
        expect(errorDeCodigo(c)).toEqual({ codigo, clave, presentacion: "AVISO" });
      }
    },
  );

  it("la fecha anterior a los datos fiscales sale con su código y SOLO la fecha declarada, y sin fecha válida cierra con el genérico", () => {
    const codigo = "COMPRAS_FECHA_ANTERIOR_A_LOS_DATOS_FISCALES";
    expect(clasificarError({ codigo, parametros: { fecha: "01/03/2026", otro: "x" } })).toEqual({
      tipo: "PUBLICO",
      codigo,
      parametros: { fecha: "01/03/2026" },
    });
    expect(errorDeCodigo(codigo)).toMatchObject({ codigo: "CATALOGO_ACCION_NO_PERMITIDA" });
    expect(clasificarError({ codigo, parametros: { fecha: "mañana" } })).not.toHaveProperty(
      "parametros",
    );
  });
});

describe("los parámetros que exige cada texto de compras", () => {
  it("son exactamente estos: uno de más o de menos cambia qué se muestra", () => {
    expect(PARAMETROS_DE_COMPRAS).toStrictEqual({
      COMPRAS_FECHA_ANTERIOR_A_LOS_DATOS_FISCALES: ["fecha"],
      COMPRAS_DIFERENCIA_SIN_CONFIRMAR: ["importe"],
      COMPRAS_OTRO_PAGO_REGISTRADO: ["importe"],
    });
  });
});
