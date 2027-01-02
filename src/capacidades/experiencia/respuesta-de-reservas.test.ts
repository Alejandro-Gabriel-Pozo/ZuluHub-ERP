import { describe, expect, it } from "vitest";
import { CATALOGO_DE_TEXTOS, type ClaveDeTexto } from "../vocabulario/catalogo";
import { marcadoresDe } from "../vocabulario/vocabulario";
import { CODIGOS_PUBLICOS } from "./respuesta";
import { CLAVES_DE_ERRORES_DE_RESERVAS, PARAMETROS_DE_RESERVAS } from "./respuesta-de-reservas";

/**
 * Los códigos de las pantallas de Reservas: cada uno con SU texto aprobado (maqueta del 11/12/2026, DEC-RES-030) y mostrado como un aviso, con los marcadores que declara. Previene: un código de Reservas
 * con el texto de otro, sin texto, o con un marcador que nadie reemplaza.
 */
describe("códigos públicos de Reservas", () => {
  it("son exactamente estos, con su texto exacto", () => {
    expect(CLAVES_DE_ERRORES_DE_RESERVAS).toEqual({
      AGENCIAS_REPETIDA: "agencias.error.repetida",
      AGENCIAS_INACTIVA: "agencias.error.inactiva",
      AGENCIAS_PORCENTAJE: "agencias.error.porcentaje",
      AGENCIAS_CAMBIO: "agencias.error.cambio",
      AGENCIAS_RESERVA_NO_VIGENTE: "agencias.error.reserva_no_vigente",
      AGENCIAS_LIQUIDADA: "agencias.error.liquidada",
      AGENCIAS_SIN_HABITACIONES: "agencias.error.sin_habitaciones",
      AGENCIAS_YA_LIQUIDADA: "agencias.error.ya_liquidada",
      AGENCIAS_SIN_PRECIO: "agencias.error.sin_precio",
      AGENCIAS_IMPORTE_CAMBIO: "agencias.error.importe_cambio",
      AGENCIAS_MOTIVO: "agencias.error.motivo",
      RESERVAS_TIPO_YA_EXISTE: "reservas.error.tipo_ya_existe",
      RESERVAS_HABITACION_YA_EXISTE: "reservas.error.habitacion_ya_existe",
      RESERVAS_CAPACIDAD_INVALIDA: "reservas.error.capacidad",
      RESERVAS_YA_CARGADO: "reservas.error.ya_cargado",
      RESERVAS_HABITACION_OCUPADA: "reservas.error.habitacion_ocupada",
      RESERVAS_FICHA_CON_ESE_DOCUMENTO: "reservas.error.ficha_con_ese_documento",
      RESERVAS_CLIENTES_DISTINTOS: "reservas.error.clientes_distintos",
      RESERVAS_SENA_SUPERA: "reservas.error.sena_supera",
      RESERVAS_SENA_CAMBIO: "reservas.error.sena_cambio",
      RESERVAS_SALIDA_SALDO_CAMBIO: "reservas.error.salida_saldo_cambio",
      RESERVAS_SALIDA_CON_SALDO: "reservas.error.salida_con_saldo",
      RESERVAS_COBRO_FACTURADO_A_CUENTA: "reservas.error.cobro_facturado_a_cuenta",
      RESERVAS_DESHACER_CON_PERMISO: "reservas.error.deshacer_con_permiso",
      RESERVAS_DESHACER_OCUPADA: "reservas.error.deshacer_ocupada",
      RESERVAS_DESHACER_SENA: "reservas.error.deshacer_sena",
      RESERVAS_DESHACER_CUENTA_CERRADA: "reservas.error.deshacer_cuenta_cerrada",
      RESERVAS_DESHACER_CON_FACTURA: "reservas.error.deshacer_con_factura",
      RESERVAS_DESHACER_CON_COBRO: "reservas.error.deshacer_con_cobro",
      RESERVAS_DESHACER_CON_CONSUMOS: "reservas.error.deshacer_con_consumos",
      RESERVAS_DESHACER_CON_PAGOS: "reservas.error.deshacer_con_pagos",
      RESERVAS_DESHACER_BLOQUEADA: "reservas.error.deshacer_bloqueada",
      RESERVAS_HABITACION_BLOQUEADA: "reservas.error.entrada_habitacion_bloqueada",
      RESERVAS_ENTRADA_ANTES_DE_FECHA: "reservas.error.entrada_antes_de_fecha",
      RESERVAS_DESHACER_SIN_MOTIVO: "reservas.error.deshacer_sin_motivo",
      RESERVAS_PENALIDAD_FACTURADA: "reservas.error.penalidad_facturada",
      RESERVAS_BLOQUEO_RESERVAS_CAMBIARON: "reservas.error.bloqueo_reservas_cambiaron",
      RESERVAS_BLOQUEO_TERMINADO: "reservas.error.bloqueo_terminado",
      RESERVAS_BLOQUEO_HORARIO_TERMINADO: "reservas.error.bloqueo_horario_terminado",
      RESERVAS_SENAS_APAGADAS: "reservas.error.senas_apagadas",
      RESERVAS_TIPO_DE_EMPRESA_YA_EXISTE: "reservas.error.tipo_de_empresa_ya_existe",
      RESERVAS_TIPO_DE_EMPRESA_EN_LA_SUCURSAL: "reservas.error.tipo_de_empresa_en_la_sucursal",
      RESERVAS_TIPO_DE_EMPRESA_EN_USO: "reservas.error.tipo_de_empresa_en_uso",
      RESERVAS_TIPO_CON_PRECIOS_COMPARTIDOS: "reservas.error.tipo_con_precios_compartidos",
      RESERVAS_TIPO_DE_EMPRESA_AJENO: "reservas.error.tipo_de_empresa_ajeno",
      RESERVAS_TARIFA_YA_EXISTE: "reservas.error.tarifa_ya_existe",
      RESERVAS_FERIADO_YA_EXISTE: "reservas.error.feriado_ya_existe",
      RESERVAS_TARIFA_CAMBIO: "reservas.error.tarifa_cambio",
      RESERVAS_POLITICA_CAMBIO: "reservas.error.politica_cambio",
      RESERVAS_POLITICA_OTRA_SUCURSAL: "reservas.error.politica_otra_sucursal",
      RESERVAS_TARIFA_EN_GUARDADO: "reservas.error.tarifa_en_guardado",
      RESERVAS_CONCEPTO_YA_ESTA: "reservas.error.concepto_ya_esta",
      RESERVAS_CONCEPTO_BASE: "reservas.error.concepto_base",
      RESERVAS_TEMPORADA_SUPERPUESTA: "reservas.error.temporada_superpuesta",
      RESERVAS_DEMASIADAS_SUCURSALES: "reservas.error.demasiadas_sucursales",
      RESERVAS_DEMASIADOS_PRECIOS: "reservas.error.demasiados_precios",
      RESERVAS_SENA_APLICADA_CAMBIO: "cuenta_corriente.sena_aplicada.ya_cambio",
      RESERVAS_SENA_APLICADA_CON_NOTA: "cuenta_corriente.sena_aplicada.con_nota",
      RESERVAS_SENA_APLICADA_MOTIVO: "cuenta_corriente.sena_aplicada.motivo_invalido",
    });
    const texto = (c: ClaveDeTexto) => CATALOGO_DE_TEXTOS[c].porDefecto;
    expect(texto("reservas.error.demasiadas_sucursales")).toBe(
      "Se pueden vincular hasta 10 sucursales.",
    );
    expect(texto("reservas.error.demasiados_precios")).toBe(
      "Son demasiados precios para guardar de una vez. Cargalos en partes: vinculá de a una sucursal.",
    );
    expect(texto("reservas.error.tipo_ya_existe")).toBe("Ya existe un tipo con ese nombre");
    expect(texto("reservas.error.habitacion_ya_existe")).toBe(
      "Ya existe una habitación con ese nombre",
    );
    expect(texto("reservas.error.ya_cargado")).toBe("Ya hay un cambio cargado para ese día");
    expect(texto("reservas.error.tipo_de_empresa_ya_existe")).toBe(
      "Ya hay un tipo de la empresa con ese nombre.",
    );
    expect(texto("reservas.error.tipo_de_empresa_en_la_sucursal")).toBe(
      "Otro tipo de esta sucursal ya usa ese tipo de la empresa.",
    );
    expect(texto("reservas.error.tipo_de_empresa_en_uso")).toBe(
      "Hay sucursales que usan este tipo.",
    );
    expect(texto("reservas.error.habitacion_ocupada")).toBe(
      "La habitación ya está ocupada o bloqueada en esas noches",
    );
  });

  it("todo código está en la tabla pública, como aviso, y sus marcadores son los que declara", () => {
    for (const [codigo, clave] of Object.entries(CLAVES_DE_ERRORES_DE_RESERVAS)) {
      expect(CODIGOS_PUBLICOS[codigo as keyof typeof CODIGOS_PUBLICOS]).toMatchObject({
        clave,
        presentacion: "AVISO",
      });
      // Un marcador sin declarar saldría escrito tal cual: cada código declara los suyos.
      expect([...marcadoresDe(CATALOGO_DE_TEXTOS[clave].porDefecto)]).toEqual(
        codigo === "RESERVAS_SALIDA_SALDO_CAMBIO" || codigo === "RESERVAS_COBRO_FACTURADO_A_CUENTA"
          ? [...PARAMETROS_DE_RESERVAS[codigo]]
          : [],
      );
    }
  });
});
