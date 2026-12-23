import { describe, expect, it } from "vitest";
import { err, ok } from "../primitivas/resultado/resultado";
import { CLAVES_DE_ERRORES_DE_COMPRAS } from "../capacidades/experiencia/respuesta-de-compras";
import { accionDeCompras, traducirErrorDeCompras } from "./errores-de-compras";
import { entradaDeEstadoDeCaja } from "./entradas-de-caja";

const ID = "0b0b0b0b-1111-4222-8333-444444444444";
const GENERICO = { codigo: "COMPRAS_ACCION_NO_PERMITIDA" };

describe("traducirErrorDeCompras", () => {
  it.each([
    ["PRECIO_INVALIDO", "COMPRAS_PRECIO_INVALIDO"],
    ["PROVEEDOR_NO_ENCONTRADO", "COMPRAS_PROVEEDOR_NO_ENCONTRADO"],
    ["PUNTO_DE_VENTA_NO_DECLARADO", "COMPRAS_PUNTO_DE_VENTA_NO_DECLARADO"],
    ["CANTIDAD_INVALIDA", "COMPRAS_CANTIDAD_INVALIDA"],
    ["RUBRO_DE_GASTO_YA_EXISTE", "COMPRAS_RUBRO_YA_EXISTE"],
    ["IMPUTACION_INVALIDA", "COMPRAS_GASTO_IMPUTACION_INVALIDA"],
    ["IMPUTACION_CAMBIO", "COMPRAS_GASTO_IMPUTACION_CAMBIO"],
  ])("%s sale como %s", (error, codigo) => {
    expect(traducirErrorDeCompras(error)).toEqual({ codigo });
  });

  it("la fecha anterior a los datos fiscales sale con su código y solo la fecha como parámetro", () => {
    expect(
      traducirErrorDeCompras({
        error: "FECHA_ANTERIOR_A_LOS_DATOS_FISCALES",
        fecha: "01/03/2026",
        otro: "no sale",
      }),
    ).toEqual({
      codigo: "COMPRAS_FECHA_ANTERIOR_A_LOS_DATOS_FISCALES",
      parametros: { fecha: "01/03/2026" },
    });
  });

  it("sin datos fiscales cargados sale con su código y sin parámetros", () => {
    expect(traducirErrorDeCompras("DATOS_FISCALES_SIN_CARGAR")).toEqual({
      codigo: "COMPRAS_DATOS_FISCALES_SIN_CARGAR",
    });
  });

  it.each([
    { error: "REMITO_YA_REGISTRADO", recepcionId: ID },
    { error: "REMITO_YA_REGISTRADO", recepcionId: null },
  ])("un remito ya cargado sale como COMPRAS_REMITO_REPETIDO y no lleva el id (%j)", (error) => {
    expect(traducirErrorDeCompras(error)).toEqual({ codigo: "COMPRAS_REMITO_REPETIDO" });
  });

  it("los demás errores de un rubro de gasto son el genérico (interfaz sobria)", () => {
    for (const error of [
      "RUBRO_DE_GASTO_NO_ENCONTRADO",
      "RUBRO_DE_GASTO_NOMBRE_INVALIDO",
      "RUBRO_DE_GASTO_CODIGO_INVALIDO",
    ]) {
      expect(traducirErrorDeCompras(error), error).toEqual(GENERICO);
    }
  });

  it("anular una nota ya descontada por un pago sale con su texto propio (el del dueño, 26/11/2026), no como el genérico", () => {
    expect(traducirErrorDeCompras("NOTA_DE_CREDITO_CON_PAGO")).toEqual({
      codigo: "COMPRAS_NOTA_CON_PAGO",
    });
    expect(traducirErrorDeCompras("NOTA_DE_CREDITO_NO_ENCONTRADA")).toEqual(GENERICO);
  });

  it("falta el motivo del cambio de condición de IVA sale con su texto propio (el del dueño, 05/12/2026); un motivo que no corresponde sale como el genérico", () => {
    expect(traducirErrorDeCompras("MOTIVO_DE_CONDICION_REQUERIDO")).toEqual({
      codigo: "COMPRAS_MOTIVO_DE_CONDICION_REQUERIDO",
    });
    expect(traducirErrorDeCompras("MOTIVO_DE_CONDICION_NO_CORRESPONDE")).toEqual(GENERICO);
  });

  it("falta el motivo de la diferencia con el total sale con su texto propio (el del dueño, 05/12/2026); un motivo que no corresponde sale como el genérico", () => {
    expect(traducirErrorDeCompras("MOTIVO_DE_DIFERENCIA_REQUERIDO")).toEqual({
      codigo: "COMPRAS_MOTIVO_DE_DIFERENCIA_REQUERIDO",
    });
    expect(traducirErrorDeCompras("MOTIVO_DE_DIFERENCIA_NO_CORRESPONDE")).toEqual(GENERICO);
  });

  it("la diferencia que no se reparte entre sucursales lleva su código y solo el importe como parámetro (DEC-COM-232)", () => {
    const error = { error: "DIFERENCIA_DEL_TOTAL_NO_SE_REPARTE", importe: "5.00", otro: "x" };
    expect(traducirErrorDeCompras(error)).toEqual({
      codigo: "COMPRAS_DIFERENCIA_NO_SE_REPARTE",
      parametros: { importe: "5.00" },
    });
  });
  it("una factura ya cargada sale como COMPRAS_FACTURA_REPETIDA y no lleva el id", () => {
    expect(
      traducirErrorDeCompras({ error: "COMPROBANTE_YA_REGISTRADO", comprobanteId: ID }),
    ).toEqual({ codigo: "COMPRAS_FACTURA_REPETIDA" });
  });

  it.each([
    "COMPRA_CONSUMIDA",
    "CORRECCION_DE_CANTIDAD_NO_DISPONIBLE",
    "CORRECCION_DESACTUALIZADA",
    "CORRECCION_SIN_CAMBIOS_PEDIDOS",
    "COSTO_SIN_FACTURA_UNICA",
    "COSTO_YA_TOMADO",
    "LIBRO_DE_SALDOS_RECHAZADO",
    "ASIENTO_DE_LA_FACTURA_NO_ENCONTRADO",
    "CONDICION_DE_IVA_NO_DISPONIBLE",
    // Los que el genérico cubre y nadie ejercitaba (GS-MARCA suma los últimos cuatro): cada uno sale como el genérico, nunca vacío.
    "PERIODO_INVALIDO",
    "MOTIVO_DE_CONDICION_NO_CORRESPONDE",
    "MOTIVO_DE_DIFERENCIA_NO_CORRESPONDE",
    "RUBRO_DE_GASTO_INACTIVO",
    "ASIENTO_DEL_PAGO_NO_ENCONTRADO",
    "ASIENTO_DE_LA_NOTA_NO_ENCONTRADO",
    "REEMPLAZO_DE_FACTURA_NO_ANULADA",
    "REEMPLAZO_DE_OTRO_PROVEEDOR",
    "NOTA_DE_DEBITO_DE_FACTURA_ANULADA",
    "NOTA_DE_DEBITO_DE_OTRO_PROVEEDOR",
    "NOTA_DE_DEBITO_SIN_FACTURA",
    "NOTA_DE_DEBITO_NO_ENCONTRADA",
    "RETENCION_INVALIDA",
    "IMPUTACION_DE_PAGO_INVALIDA",
    "IMPUTACIONES_EXCEDEN_LO_CANCELADO",
    "ANTICIPO_APLICADO",
    "APLICACION_EXCEDE_LO_DISPONIBLE",
    "RETENCION_NO_ENCONTRADA",
    "IMPORTE_DE_APLICACION_INVALIDO",
    "RETENCION_YA_ANULADA",
    "DATOS_DE_RETENCION_CAMBIARON",
    "SALIDA_NO_ENCONTRADA",
    "SALIDA_NO_CANDIDATA",
    "MARCA_NO_ENCONTRADA",
    "MARCA_YA_ANULADA",
    // De stock y del directorio: otro módulo puede sumar uno sin romper compras.
    "PRODUCTO_OCULTO",
    "DEPOSITO_INACTIVO",
    "PARTE_NO_ENCONTRADA",
    "UN_ERROR_QUE_NADIE_CONOCE",
  ])("%s sale como el genérico", (error) => {
    expect(traducirErrorDeCompras(error)).toEqual(GENERICO);
  });

  it.each([
    ["FACTURA_NO_CORRESPONDE_AL_NIVEL", "COMPRAS_FACTURA_NO_CORRESPONDE_AL_NIVEL"],
    ["CUIT_REQUERIDO_EN_PRIMERA_FACTURA", "COMPRAS_CUIT_REQUERIDO"],
    ["CUIT_INVALIDO", "COMPRAS_CUIT_INVALIDO"],
    ["ALICUOTA_REQUERIDA", "COMPRAS_ALICUOTA_REQUERIDA"],
    ["FACTURA_REQUERIDA", "COMPRAS_FACTURA_REQUERIDA"],
    ["LINEAS_REQUERIDAS", "COMPRAS_LINEAS_REQUERIDAS"],
    ["LINEA_SIN_PRECIO", "COMPRAS_LINEA_SIN_PRECIO"],
    ["FECHA_INVALIDA", "COMPRAS_FECHA_INVALIDA"],
    ["LA_SUMA_DE_LOS_MEDIOS_NO_ES_EL_TOTAL", "COMPRAS_MEDIOS_NO_SUMAN"],
    ["NADA_PARA_PAGAR", "COMPRAS_NADA_PARA_PAGAR"],
    ["DEPOSITO_A_ELEGIR", "COMPRAS_DEPOSITO_A_ELEGIR"],
    ["ORDEN_NO_CORRESPONDE_AL_NIVEL", "COMPRAS_NIVEL_SIN_ORDEN_Y_RECEPCION"],
    ["RECEPCION_SEPARADA_NO_CORRESPONDE_AL_NIVEL", "COMPRAS_NIVEL_SIN_ORDEN_Y_RECEPCION"],
    ["SIN_SESION_ABIERTA", "COMPRAS_CAJA_CERRADA"],
    ["CAJA_EN_CIERRE", "COMPRAS_CAJA_EN_CIERRE"],
    ["CAJA_CERRADA_PARA_ANULAR", "COMPRAS_ANULAR_CON_CAJA_CERRADA"],
    ["CAJA_DE_OTRA_SUCURSAL", "COMPRAS_CAJA_NO_DISPONIBLE"],
    ["CAJA_INACTIVA", "COMPRAS_CAJA_NO_DISPONIBLE"],
  ])("el motivo corregible %s sale como %s (DEC-PAN-122)", (error, codigo) => {
    expect(traducirErrorDeCompras(error)).toEqual({ codigo });
  });

  it.each([
    // Los códigos cuyo texto aprobado NO dice lo que el motivo significa quedan en el genérico hasta que haya texto propio.
    "ALICUOTA_NO_DISCRIMINADA",
    "PERIODO_INVALIDO",
    "COMPROBANTE_ANULADO",
    "CAJA_NO_ENCONTRADA",
    "JORNADA_DE_CAJA_NO_ABIERTA",
    "EXPORTACION_DEMASIADO_GRANDE",
  ])("%s todavía sale como el genérico (su texto no está aprobado)", (error) => {
    expect(traducirErrorDeCompras(error)).toEqual(GENERICO);
  });

  it("una acción rechazada por un motivo corregible dice cuál es, deja el interno en el registro y no lo trae en la respuesta", async () => {
    const registros: string[] = [];
    const r = await accionDeCompras(
      { registrar: (d) => registros.push(d) },
      { cualquiera: 1 },
      (crudo) => ok(crudo),
      () => Promise.resolve(err("FACTURA_NO_CORRESPONDE_AL_NIVEL")),
      () => 1,
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.codigo).toBe("COMPRAS_FACTURA_NO_CORRESPONDE_AL_NIVEL");
    expect(r.error.clave).toBe(
      CLAVES_DE_ERRORES_DE_COMPRAS.COMPRAS_FACTURA_NO_CORRESPONDE_AL_NIVEL,
    );
    expect(Object.values(r.error)).not.toContain("FACTURA_NO_CORRESPONDE_AL_NIVEL");
    expect(registros).toEqual(["[rechazo] modulo=compras interno=FACTURA_NO_CORRESPONDE_AL_NIVEL"]);
  });

  it("un código interno no mapeado sigue saliendo como el genérico y también deja su motivo", async () => {
    const registros: string[] = [];
    const r = await accionDeCompras(
      { registrar: (d) => registros.push(d) },
      {},
      (crudo) => ok(crudo),
      () => Promise.resolve(err("UN_ERROR_QUE_NADIE_CONOCE")),
      () => 1,
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.codigo).toBe("COMPRAS_ACCION_NO_PERMITIDA");
    expect(registros).toEqual(["[rechazo] modulo=compras interno=UN_ERROR_QUE_NADIE_CONOCE"]);
  });

  it("el mismo rechazo repetido da la misma respuesta (nada cambia al reintentar)", async () => {
    const hacer = () =>
      accionDeCompras(
        { registrar: () => undefined },
        {},
        (crudo) => ok(crudo),
        () => Promise.resolve(err("SIN_SESION_ABIERTA")),
        () => 1,
      );
    expect(await hacer()).toEqual(await hacer());
  });

  it("una marca de salida ya hecha sale como el genérico y no lleva el id de la ganadora", () => {
    expect(traducirErrorDeCompras({ error: "SALIDA_YA_MARCADA", marcaId: ID })).toEqual(GENERICO);
  });

  it.each([
    { error: "COMPROBANTE_YA_PAGADO", pagoId: ID },
    { error: "FUNCION_NO_INCLUIDA", perilla: "conciliacion_de_tres_vias" },
    { error: "ALGO_NUEVO" },
  ])(
    "un error de negocio con forma de objeto y sin texto propio sale como el genérico (%j)",
    (e) => {
      expect(traducirErrorDeCompras(e)).toEqual(GENERICO);
    },
  );

  it.each([
    "SIN_PERMISO",
    "MODULO_EN_DESARROLLO",
    "SESION_VENCIDA",
    { codigo: "EMPRESA_NO_OPERA" },
    { tipo: "Inesperado" },
    7,
    null,
    undefined,
  ])("lo que ya es público o no es de negocio pasa sin cambios (%j)", (error) => {
    expect(traducirErrorDeCompras(error)).toBe(error);
  });

  it("solo un TEXTO es un código: un objeto que se lee como uno (toString) pasa sin cambios", () => {
    const disfrazado = { toString: () => "PRECIO_INVALIDO" };
    expect(traducirErrorDeCompras(disfrazado)).toBe(disfrazado);
  });

  it("un nombre heredado del prototipo no es un código: es un texto sin conocer, el genérico", () => {
    expect(traducirErrorDeCompras("constructor")).toEqual(GENERICO);
    expect(traducirErrorDeCompras({ error: "constructor" })).toEqual(GENERICO);
  });
});

describe("traducirErrorDeCompras: todos los errores propios de compras", () => {
  it.each([
    // Los adjuntos (0195): ninguno tiene texto propio; salen como el genérico (interfaz sobria).
    "ADJUNTO_NO_ENCONTRADO",
    "ADJUNTO_TOPE",
    "PEDIDO_DE_PAGO_NO_ENCONTRADO",
    "PEDIDO_DE_PAGO_YA_ANULADO",
    "PEDIDO_DE_PAGO_INVALIDO",
    "PEDIDO_DE_PAGO_CLAVE_REUTILIZADA",
    "PEDIDO_DE_PAGO_FACTURA_NO_PEDIBLE",
    "PEDIDO_DE_PAGO_EXCEDE_EL_SALDO",
    "PEDIDO_DE_PAGO_ARCHIVOS_EXCEDEN",
    "DESTINATARIO_INVALIDO",
    "DESTINATARIO_NO_CONFIGURADO",
    "ADJUNTO_YA_ANULADO",
    "ALMACEN_NO_DISPONIBLE",
    "ARCHIVO_DISTINTO_DE_LO_PEDIDO",
    "ARCHIVO_HUELLA_INVALIDA",
    "ARCHIVO_NO_SUBIDO",
    "ARCHIVO_TAMANO_INVALIDO",
    "ARCHIVO_TIPO_NO_ADMITIDO",
    "AJUSTE_INVALIDO",
    "AJUSTE_NO_ENCONTRADO",
    "AJUSTE_YA_ANULADO",
    "CREDITO_NO_ENCONTRADO",
    "CREDITO_NO_REINTEGRABLE",
    "REINTEGRO_INVALIDO",
    "INGRESO_DE_CAJA_RECHAZADO",
    "INGRESO_DE_CAJA_NO_ANULABLE",
    "REINTEGRO_NO_ENCONTRADO",
    "REINTEGRO_YA_ANULADO",
    "ALICUOTA_INVALIDA",
    "ALICUOTA_NO_DISCRIMINADA",
    "ASIGNACIONES_INVALIDAS",
    "ASIGNACION_DE_OTRO_PRODUCTO",
    "ASIGNACION_NO_CONCILIABLE",
    "CAJA_NO_ENCONTRADA",
    "CANTIDAD_ASIGNADA_EXCEDE_LO_FACTURADO",
    "CANTIDAD_ASIGNADA_EXCEDE_LO_RECIBIDO",
    "CANTIDAD_SEGUN_REMITO_INVALIDA",
    "COMPRA_CONSUMIDA",
    "COMPRA_SIMPLE_NO_LLEVA_FACTURA",
    "COMPROBANTE_ANULADO",
    "COMPROBANTE_CONCILIADO",
    "COMPROBANTE_CON_NOTA_DE_CREDITO",
    "COMPROBANTE_NO_ENCONTRADO",
    "COMPROBANTE_NO_PAGABLE",
    "CONCILIACION_NO_ENCONTRADA",
    "CONCILIACION_YA_ANULADA",
    "CONDICION_DE_IVA_NO_DISPONIBLE",
    "CONDICION_INVALIDA",
    "CAUSA_DE_CORRECCION_INVALIDA",
    "CONTROL_INVALIDO",
    "CORRECCION_BAJO_LO_CONCILIADO",
    "CORRECCION_DE_CANTIDAD_NO_DISPONIBLE",
    "CORRECCION_DESACTUALIZADA",
    "CORRECCION_NO_SOPORTADA_PARA_LA_LINEA",
    "CORRECCION_SIN_CAMBIOS_PEDIDOS",
    "DEPOSITO_DE_CALIDAD_NO_CONFIGURADO",
    "DEVOLUCION_DE_OTRO_PRODUCTO",
    "DEVOLUCION_DE_OTRO_PROVEEDOR",
    "DEVOLUCION_DE_RECEPCION_NO_CONFIRMADA",
    "DEVOLUCION_EXCEDE_LO_RECIBIDO",
    "DEVOLUCION_NO_ENCONTRADA",
    "DEVOLUCION_YA_CUBIERTA",
    "DIFERENCIA_ANULADA",
    "DIFERENCIA_NO_ENCONTRADA",
    "DIFERENCIA_YA_RESUELTA",
    "EGRESO_DE_CAJA_NO_ANULABLE",
    "EGRESO_DE_CAJA_RECHAZADO",
    "EXPORTACION_DEMASIADO_GRANDE",
    "FUERA_DE_RANGO",
    "JORNADA_DE_CAJA_NO_ABIERTA",
    "LINEA_DE_ORDEN_DE_OTRO_PRODUCTO",
    "LINEA_DE_ORDEN_RETIRADA",
    "LINEA_NO_CONCILIADA_ENTERA",
    "LINEA_NO_ENCONTRADA",
    "LINEA_REPETIDA",
    "MEDIO_INVALIDO",
    "MONEDA_NO_SOPORTADA",
    "MOTIVO_REQUERIDO",
    "MOTIVO_DE_DEVOLUCION_INVALIDO",
    "NIVEL_INVALIDO",
    "NOTA_DE_CREDITO_DE_FACTURA_ANULADA",
    "NOTA_DE_CORRECCION_INVALIDA",
    "NOTA_DE_CREDITO_DE_OTRO_PROVEEDOR",
    "NOTA_DE_CREDITO_EXCEDE_LA_FACTURA",
    "NOTA_DE_CREDITO_NO_ENCONTRADA",
    "NOTA_DE_CREDITO_SIN_FACTURA",
    "NUMERO_DE_COMPROBANTE_INVALIDO",
    "OBSERVACION_INVALIDA",
    "OBSERVACION_REQUERIDA",
    "ORDEN_CON_RECEPCIONES",
    "ORDEN_CON_RECEPCIONES_PENDIENTES",
    "ORDEN_DE_OTRO_PROVEEDOR",
    "ORDEN_NO_ENCONTRADA",
    "ORDEN_NO_ESTA_PEDIDA",
    "ORDEN_NO_ES_BORRADOR",
    "ORDEN_YA_CERRADA",
    "PAGO_NO_ENCONTRADO",
    "PAGO_YA_ANULADO",
    "PEDIDO_NO_ENCONTRADO",
    "PEDIDO_YA_PENDIENTE",
    "PEDIDO_YA_RESUELTO",
    "PESO_REAL_INVALIDO",
    "PESO_REAL_NO_CORRESPONDE",
    "PESO_REAL_REQUERIDO",
    "PRECIO_POR_INVALIDO",
    "PRESENTACION_INVALIDA",
    "PRESENTACION_NO_ENCONTRADA",
    "PRODUCTO_NO_COMPRABLE",
    "PROVEEDOR_CON_OTRO_DOCUMENTO",
    "PUNTO_DE_VENTA_INVALIDO",
    "RECEPCION_EXCEDE_LA_ORDEN",
    "RECEPCION_EXCEDE_LA_ORDEN_SIN_CONFIRMAR",
    "RECEPCION_NO_CONFIRMADA",
    "RECEPCION_NO_ENCONTRADA",
    "RECEPCION_YA_ANULADA",
    "RECEPCION_YA_CONFIRMADA",
    "RESOLUCION_INVALIDA",
    "SALIDA_DE_CAJA_INVALIDA",
    "SALIDA_DE_CAJA_SOLO_EN_EFECTIVO",
    "TEMPERATURA_INVALIDA",
    "TIPO_DE_COMPROBANTE_INVALIDO",
    "TOLERANCIA_INVALIDA",
    "TOTAL_INVALIDO",
    "TRIBUTO_INVALIDO",
    "UNIDAD_DE_PRECIO_REQUERIDA",
    "VINCULO_INVALIDO",
  ])("%s sale como el genérico (no tiene texto propio)", (error) => {
    expect(traducirErrorDeCompras(error)).toEqual(GENERICO);
  });
});

describe("accionDeCompras", () => {
  const registrados: string[] = [];
  const respuesta = {
    registrar: (d: string) => registrados.push(d),
    azar: () => new Uint8Array(4),
  };
  const leer = entradaDeEstadoDeCaja;

  it("un pedido sin forma da el genérico y no corre nada", async () => {
    let corrio = false;
    const r = await accionDeCompras(
      respuesta,
      { cajaId: "no" },
      leer,
      () => {
        corrio = true;
        return Promise.resolve(ok(1));
      },
      (n) => n,
    );
    expect(corrio).toBe(false);
    expect(r).toEqual({
      ok: false,
      error: {
        codigo: "COMPRAS_ACCION_NO_PERMITIDA",
        clave: "compras.error.sin_permiso",
        presentacion: "AVISO",
      },
    });
  });

  it("un resultado ok se presenta con lo que la pantalla necesita", async () => {
    const r = await accionDeCompras(
      respuesta,
      { cajaId: ID },
      leer,
      () => Promise.resolve(ok({ id: ID, interno: "secreto" })),
      (s) => ({ id: s.id }),
    );
    expect(r).toEqual({ ok: true, dato: { id: ID } });
  });

  it("un error del dominio sale con su código público de compras", async () => {
    const r = await accionDeCompras(
      respuesta,
      { cajaId: ID },
      leer,
      () => Promise.resolve(err({ error: "REMITO_YA_REGISTRADO", recepcionId: ID })),
      () => 1,
    );
    expect(r.ok === false && r.error.codigo).toBe("COMPRAS_REMITO_REPETIDO");
  });

  it("un error del guard pasa con su motivo", async () => {
    const r = await accionDeCompras(
      respuesta,
      { cajaId: ID },
      leer,
      () => Promise.resolve(err("SIN_PERMISO")),
      () => 1,
    );
    expect(r.ok === false && r.error.codigo).toBe("SIN_PERMISO");
  });

  it("una excepción sale sin detalle y con referencia; el detalle va al registro", async () => {
    const r = await accionDeCompras(
      respuesta,
      { cajaId: ID },
      leer,
      () => Promise.reject(new Error("relation x does not exist")),
      () => 1,
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.codigo).toBe("ERROR_INTERNO");
    expect(JSON.stringify(r.error)).not.toContain("relation");
    expect(registrados.some((x) => x.includes("relation x does not exist"))).toBe(true);
  });
});
