import { describe, expect, it } from "vitest";
import { err, ok } from "../primitivas/resultado/resultado";
import { CONTROL_DE_EFECTIVO_NEGATIVO } from "../modulos/caja/publico";
import {
  accionDeCaja,
  confirmacionDeEfectivoNegativo,
  traducirErrorDeCaja,
} from "./errores-de-caja";
import { entradaDeEstadoDeMedio } from "./entradas-de-caja";

const ID = "0b0b0b0b-1111-4222-8333-444444444444";

describe("traducirErrorDeCaja", () => {
  it.each([
    ["MEDIO_DUPLICADO", "CAJA_MEDIO_REPETIDO"],
    ["MEDIO_INACTIVO_CON_ESE_NOMBRE", "CAJA_MEDIO_REPETIDO"],
    ["TIPO_DE_MEDIO_INVALIDO", "CAJA_ACCION_NO_PERMITIDA"],
    ["NOMBRE_DE_MEDIO_INVALIDO", "CAJA_ACCION_NO_PERMITIDA"],
    ["TIPO_DE_MEDIO_YA_EXISTE", "CAJA_ACCION_NO_PERMITIDA"],
    ["EFECTIVO_NO_SE_DESACTIVA", "CAJA_ACCION_NO_PERMITIDA"],
    ["MEDIO_NO_ENCONTRADO", "CAJA_ACCION_NO_PERMITIDA"],
    ["VERSION_DESACTUALIZADA", "CAJA_ACCION_NO_PERMITIDA"],
    ["CUENTA_DUPLICADA", "CAJA_CUENTA_REPETIDA"],
    ["CAJA_DUPLICADA", "CAJA_CAJA_REPETIDA"],
    ["CAJA_INACTIVA_CON_ESE_NOMBRE", "CAJA_CAJA_REPETIDA"],
    ["IDENTIFICADOR_EXTERNO_INVALIDO", "CAJA_IDENTIFICADOR_INVALIDO"],
    ["TIPO_DE_CUENTA_INVALIDO", "CAJA_ACCION_NO_PERMITIDA"],
    ["NOMBRE_DE_CUENTA_INVALIDO", "CAJA_ACCION_NO_PERMITIDA"],
    ["NOMBRE_DE_CAJA_INVALIDO", "CAJA_ACCION_NO_PERMITIDA"],
    ["CUENTA_DE_COBRO_NO_ENCONTRADA", "CAJA_ACCION_NO_PERMITIDA"],
    ["CAJA_NO_ENCONTRADA", "CAJA_ACCION_NO_PERMITIDA"],
    ["CAJA_CON_SESION_VIGENTE", "CAJA_ACCION_NO_PERMITIDA"],
    ["SUCURSAL_NO_ENCONTRADA", "CAJA_ACCION_NO_PERMITIDA"],
    ["SUCURSAL_INACTIVA", "CAJA_ACCION_NO_PERMITIDA"],
    ["SUCURSAL_FUERA_DE_ALCANCE", "CAJA_ACCION_NO_PERMITIDA"],
  ])("%s sale como %s", (error, codigo) => {
    expect(traducirErrorDeCaja(error)).toEqual({ codigo });
  });

  it.each([
    "CLAVE_DE_IDEMPOTENCIA_INVALIDA",
    "MONEDA_NO_SOPORTADA",
    "HORA_DE_CORTE_INVALIDA",
    "ZONA_HORARIA_INVALIDA",
    "INSTANTE_INVALIDO",
    "CAJA_INACTIVA",
    "CONTEO_DUPLICADO",
    "CONTEO_DE_MEDIO_AJENO",
    "OBSERVACION_INVALIDA",
    "MOVIMIENTO_NO_ANULABLE",
    "CORRIGE_JORNADA_NO_ADMITIDO",
    "JORNADA_A_CORREGIR_NO_ENCONTRADA",
    "JORNADA_A_CORREGIR_NO_ANTERIOR",
    "MEDIO_INACTIVO",
    "CUENTA_DE_COBRO_NO_ADMITIDA",
    "CUENTA_DE_COBRO_DE_OTRA_SUCURSAL",
    "CUENTA_DE_COBRO_INACTIVA",
    "CURSOR_INVALIDO",
    "LIMITE_INVALIDO",
    "CLAVE_REUTILIZADA",
    "IMPORTE_INVALIDO",
    "CAJA_REQUERIDA",
    "SESION_NO_ENCONTRADA",
    "SESION_CERRADA",
    "SESION_EN_CIERRE",
    "MOTIVO_INVALIDO",
    "CONFORME_NO_ADMITIDO_EN_EFECTIVO",
    "CONTEO_DE_EFECTIVO_FALTANTE",
    "MOVIMIENTO_NO_ENCONTRADO",
    "MOVIMIENTO_YA_ANULADO",
    "MOVIMIENTO_DE_OTRA_PERSONA",
    "JORNADA_A_CORREGIR_NO_CERRADA",
    "CUENTA_DE_COBRO_INCOMPATIBLE",
    { codigo: "CAJA_YA_ABIERTA", sesionId: ID },
    { codigo: "CONTEO_INVALIDO", campo: "billetes" },
    { codigo: "CONTEO_O_CONFORME_FALTANTE", lineas: [] },
    { codigo: "MOVIMIENTO_CON_ORIGEN", origenTipo: "COBRANZA", origenId: ID },
  ])("la operación de la caja: %j sale como el genérico (sin texto propio aprobado)", (error) => {
    expect(traducirErrorDeCaja(error)).toEqual({ codigo: "CAJA_ACCION_NO_PERMITIDA" });
  });

  it.each([
    "CAJA_DE_OTRA_SUCURSAL",
    "COBRANZA_DE_OTRA_SUCURSAL",
    "COBRANZA_NO_ENCONTRADA",
    "SIN_COBRO_PARA_DEVOLVER",
    "LINEAS_INVALIDAS",
    "LINEA_REPETIDA",
    "DEVOLUCION_NO_ENCONTRADA",
    "DEVOLUCION_YA_ANULADA",
    "DEVOLUCION_DE_TICKET_ANULADO",
    "DEVOLUCION_NO_DISPONIBLE",
    "MEDIO_NO_ADMITIDO",
    "MOVIMIENTO_CON_DEVOLUCION",
    "RUBRO_OBLIGATORIO",
    "RUBRO_NO_ADMITIDO",
    "RUBRO_NO_ENCONTRADO",
    "RUBRO_INACTIVO",
    // El ingreso de dinero sin ticket y su anulación (PR-E1).
    "TERCERO_INVALIDO",
    "CONCEPTO_INVALIDO",
    "COBROS_INVALIDOS",
    "ORIGEN_INVALIDO",
    "INGRESO_NO_ENCONTRADO",
    "INGRESO_YA_ANULADO",
    "INGRESO_CON_DEVOLUCION",
    "COBRO_CON_FACTURA_VINCULADA",
  ])("la devolución, el rubro y el ingreso de dinero: %s sale como el genérico", (error) => {
    expect(traducirErrorDeCaja(error)).toEqual({ codigo: "CAJA_ACCION_NO_PERMITIDA" });
  });

  it.each([
    ["SERVICIO_ABIERTO", "CAJA_SERVICIO_ABIERTO"],
    ["CAJA_SIN_EFECTIVO_SUFICIENTE", "CAJA_SIN_EFECTIVO_SUFICIENTE"],
    ["DEVOLUCION_SUPERA_LO_COBRADO", "CAJA_DEVOLUCION_SUPERA_LO_COBRADO"],
  ])("%s sale con su texto propio (%s)", (error, codigo) => {
    expect(traducirErrorDeCaja(error)).toEqual({ codigo });
  });

  it.each([
    ["JORNADA_EN_AUDITORIA", "CIERRE_DIA_EN_CIERRE"],
    ["JORNADA_CERRADA", "CIERRE_DIA_CERRADO"],
  ])(
    "con el día en cierre o cerrado (%s) sale su aviso propio, no el genérico",
    (error, codigo) => {
      expect(traducirErrorDeCaja(error)).toEqual({ codigo });
    },
  );

  it("un dato que el medio no admite sale como el genérico", () => {
    expect(
      traducirErrorDeCaja({ codigo: "DATO_NO_ADMITIDO_POR_EL_MEDIO", dato: "cuotas" }),
    ).toEqual({ codigo: "CAJA_ACCION_NO_PERMITIDA" });
  });

  it.each([
    { codigo: "LIMITE_DEL_PLAN", perilla: "cajas_por_sucursal", limite: 1, usoActual: 1 },
    { codigo: "FUNCION_NO_INCLUIDA", perilla: "cajas_por_sucursal" },
  ])(
    "un límite del plan o una función que el plan no incluye sale como el genérico (%j)",
    (error) => {
      expect(traducirErrorDeCaja(error)).toEqual({ codigo: "CAJA_ACCION_NO_PERMITIDA" });
    },
  );

  it.each([
    "SIN_PERMISO",
    "MODULO_EN_DESARROLLO",
    { codigo: "EMPRESA_NO_OPERA" },
    { tipo: "Inesperado" },
    7,
    null,
    undefined,
  ])("lo que no es de caja pasa sin cambios (%j)", (error) => {
    expect(traducirErrorDeCaja(error)).toBe(error);
  });

  it("solo un TEXTO es un código: un objeto que se lee como uno (toString) pasa sin cambios", () => {
    const disfrazado = { toString: () => "MEDIO_DUPLICADO" };
    expect(traducirErrorDeCaja(disfrazado)).toBe(disfrazado);
  });

  it("un nombre heredado del prototipo no es un código (ni `constructor`)", () => {
    expect(traducirErrorDeCaja("constructor")).toBe("constructor");
    expect(traducirErrorDeCaja({ codigo: "constructor" })).toEqual({ codigo: "constructor" });
  });
});

describe("accionDeCaja", () => {
  const registrados: string[] = [];
  const respuesta = {
    registrar: (d: string) => registrados.push(d),
    azar: () => new Uint8Array(4),
  };

  it("un pedido sin forma da el genérico y no corre nada", async () => {
    let corrio = false;
    const r = await accionDeCaja(
      respuesta,
      { medioDePagoId: "no" },
      entradaDeEstadoDeMedio,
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
        codigo: "CAJA_ACCION_NO_PERMITIDA",
        clave: "caja.error.accion_no_permitida",
        presentacion: "AVISO",
      },
    });
  });

  it("un resultado ok se presenta con lo que la pantalla necesita", async () => {
    const r = await accionDeCaja(
      respuesta,
      { medioDePagoId: ID },
      entradaDeEstadoDeMedio,
      (e) => Promise.resolve(ok({ id: e.medioDePagoId, interno: "secreto" })),
      (s) => ({ id: s.id }),
    );
    expect(r).toEqual({ ok: true, dato: { id: ID } });
  });

  it("un error del dominio sale con su código público de caja", async () => {
    const r = await accionDeCaja(
      respuesta,
      { medioDePagoId: ID },
      entradaDeEstadoDeMedio,
      () => Promise.resolve(err("MEDIO_DUPLICADO")),
      () => 1,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.codigo).toBe("CAJA_MEDIO_REPETIDO");
  });

  it("un error del guard pasa con su motivo", async () => {
    const r = await accionDeCaja(
      respuesta,
      { medioDePagoId: ID },
      entradaDeEstadoDeMedio,
      () => Promise.resolve(err("SIN_PERMISO")),
      () => 1,
    );
    expect(r.ok === false && r.error.codigo).toBe("SIN_PERMISO");
  });

  it("una excepción sale sin detalle y con referencia; el detalle va al registro", async () => {
    const r = await accionDeCaja(
      respuesta,
      { medioDePagoId: ID },
      entradaDeEstadoDeMedio,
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

describe("el ingreso sin decir quién pagó", () => {
  const aviso = {
    codigo: "CONTROL_REQUIERE_CONFIRMACION",
    control: "caja.ingreso_sin_identificar",
  };

  it("pide confirmar con su propio código", () => {
    expect(traducirErrorDeCaja(aviso)).toEqual({ codigo: "CAJA_INGRESO_SIN_IDENTIFICAR" });
  });

  it("otro control, otro código o solo el nombre del control pasan sin cambios", () => {
    for (const error of [
      { ...aviso, control: "caja.salida_sin_identificar" },
      { ...aviso, control: "" },
      { ...aviso, codigo: "OTRO_CODIGO" },
      { control: "caja.ingreso_sin_identificar" },
      "CONTROL_REQUIERE_CONFIRMACION",
    ]) {
      expect(traducirErrorDeCaja(error), JSON.stringify(error)).toBe(error);
    }
  });
});

describe("devoluciones, ingresos de dinero y caja fuerte: cada error con su código", () => {
  it.each([
    ["DEVOLUCION_REQUIERE_NOTA_DE_CREDITO", "CAJA_DEVOLUCION_REQUIERE_NOTA_DE_CREDITO"],
    ["INGRESO_DE_OTRA_SUCURSAL", "CAJA_ACCION_NO_PERMITIDA"],
    ["INGRESO_DE_CUENTA_CORRIENTE", "CAJA_ACCION_NO_PERMITIDA"],
    ["CAJA_FUERTE_SIN_SALDO_SUFICIENTE", "CAJA_FUERTE_SIN_SALDO_SUFICIENTE"],
    ["CAJA_FUERTE_NO_ENCONTRADA", "CAJA_ACCION_NO_PERMITIDA"],
    ["CAJA_FUERTE_DUPLICADA", "CAJA_ACCION_NO_PERMITIDA"],
    ["CAJA_FUERTE_YA_ARRANCADA", "CAJA_ACCION_NO_PERMITIDA"],
    ["CAJA_FUERTE_SIN_SALDO_INICIAL", "CAJA_ACCION_NO_PERMITIDA"],
    ["CAJA_FUERTE_SALDO_CAMBIO", "CAJA_FUERTE_SALDO_CAMBIO"],
    ["SENTIDO_INVALIDO", "CAJA_ACCION_NO_PERMITIDA"],
  ])("%s → %s", (error, codigo) => {
    expect(traducirErrorDeCaja(error)).toEqual({ codigo });
  });
});

describe("la caja que no está abierta al devolver", () => {
  it.each([
    ["CAJA_EN_CIERRE", "VENTAS_CAJA_EN_CIERRE"],
    ["SIN_SESION_ABIERTA", "VENTAS_CAJA_CERRADA"],
  ])("%s sale con su texto ya aprobado, no como inesperado", (interno, codigo) => {
    expect(traducirErrorDeCaja({ codigo: interno, cajaId: "c" })).toEqual({ codigo });
  });
});

describe("los códigos que faltaban, cada uno con su código exacto", () => {
  it.each([
    ["FALTA_EXPLICAR_LA_DIFERENCIA", "CAJA_FALTA_EXPLICAR_LA_DIFERENCIA"],
    ["FALTA_CONFIRMAR_EL_CONTEO", "CAJA_FALTA_CONFIRMAR_EL_CONTEO"],
    ["CONTEO_CAMBIO", "CAJA_CONTEO_CAMBIO"],
    ["MOVIMIENTO_DE_COMPRAS", "CAJA_SE_ANULA_EN_COMPRAS"],
    ["PAGO_SIN_EGRESO_DE_CAJA", "CAJA_ACCION_NO_PERMITIDA"],
    ["EGRESO_DE_CAJA_SE_PUEDE_ANULAR", "CAJA_ACCION_NO_PERMITIDA"],
    ["EGRESO_DE_CAJA_YA_ANULADO", "CAJA_ACCION_NO_PERMITIDA"],
    ["INGRESO_NO_COINCIDE_CON_EL_EGRESO", "CAJA_ACCION_NO_PERMITIDA"],
  ])("%s sale como %s", (error, codigo) => {
    expect(traducirErrorDeCaja(error)).toStrictEqual({ codigo });
  });
});

describe("«Registrar igual»: la confirmación del efectivo en negativo", () => {
  it("solo un `true` manda la confirmación del control; sin él no viaja nada", () => {
    expect(confirmacionDeEfectivoNegativo(true)).toStrictEqual({
      confirmaciones: [CONTROL_DE_EFECTIVO_NEGATIVO],
    });
    expect(confirmacionDeEfectivoNegativo(false)).toStrictEqual({});
    expect(confirmacionDeEfectivoNegativo(undefined)).toStrictEqual({});
  });
});

describe("la caja que quedaría bajo cero", () => {
  const aviso = {
    codigo: "CONTROL_REQUIERE_CONFIRMACION",
    control: CONTROL_DE_EFECTIVO_NEGATIVO,
  };

  it("con el importe, avisa con él", () => {
    const parametros = { saldo: "-10.00" };
    expect(traducirErrorDeCaja({ ...aviso, parametros })).toStrictEqual({
      codigo: "CAJA_EFECTIVO_NEGATIVO_AVISA",
      parametros,
    });
  });

  it("sin el importe (conteo ciego), avisa sin nada que lo deje deducir", () => {
    expect(traducirErrorDeCaja(aviso)).toStrictEqual({
      codigo: "CAJA_EFECTIVO_NEGATIVO_A_CIEGAS",
    });
  });

  it("otro control u otro código pasan sin cambios", () => {
    for (const error of [
      { ...aviso, control: "caja.otro_control" },
      { ...aviso, codigo: "OTRO_CODIGO" },
      { control: CONTROL_DE_EFECTIVO_NEGATIVO },
    ]) {
      expect(traducirErrorDeCaja(error), JSON.stringify(error)).toBe(error);
    }
  });
});

describe("devolver más de lo que admite el ticket", () => {
  it("sale con su código y los importes que trae", () => {
    const parametros = { importe: "100.00" };
    expect(traducirErrorDeCaja({ error: "DEVOLUCION_SUPERA_EL_TOPE", parametros })).toStrictEqual({
      codigo: "CAJA_DEVOLUCION_SUPERA_EL_TOPE",
      parametros,
    });
  });
});

describe("el motivo de un rechazo queda registrado como de caja", () => {
  it("un error del dominio se registra con el módulo y su código interno", async () => {
    const registrados: string[] = [];
    await accionDeCaja(
      { registrar: (d: string) => registrados.push(d), azar: () => new Uint8Array(4) },
      { medioDePagoId: ID },
      entradaDeEstadoDeMedio,
      () => Promise.resolve(err("MEDIO_DUPLICADO")),
      () => 1,
    );
    expect(registrados).toStrictEqual(["[rechazo] modulo=caja interno=MEDIO_DUPLICADO"]);
  });
});
