import { CONTROL_DE_EFECTIVO_NEGATIVO } from "../modulos/caja/publico";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import { errorDeCodigo } from "../capacidades/experiencia/respuesta";
import type { CodigoDeCaja } from "../capacidades/experiencia/respuesta-de-caja";
import {
  CODIGO_DE_JORNADA,
  type CodigoDeCierre,
} from "../capacidades/experiencia/respuesta-de-cierre";
import type { MotivoDeRechazo } from "../capacidades/permisos/guard";
import type {
  ErrorAlAbrirSesion,
  ErrorAlAnularDevolucion,
  ErrorAlAnularIngresoDeDinero,
  ErrorAlDevolverIngresoDeDinero,
  ErrorAlRegistrarIngresoDeDinero,
  ErrorAlAnularMovimientoDeCaja,
  ErrorAlCancelarCierre,
  ErrorAlCerrarSesion,
  ErrorAlConsultarCobrosDevolubles,
  ErrorAlConsultarElEstadoDeLaCaja,
  ErrorAlConsultarOpcionesDeApertura,
  ErrorAlDevolverDinero,
  ErrorAlIniciarCierre,
  ErrorAlListarMovimientos,
  ErrorAlPrepararCierre,
  ErrorAlRegistrarAjuste,
  ErrorAlRegistrarMovimientoManual,
  ErrorAlResumirSesion,
  ErrorAlVerLaUltimaSesion,
  ErrorAlCambiarElEstadoDeUnaCuentaDeCobro,
  ErrorAlCrearCaja,
  ErrorAlCrearCuentaDeCobro,
  ErrorAlCrearMedioDePago,
  ErrorAlDesactivarCaja,
  ErrorAlDesactivarMedioDePago,
  ErrorAlEditarCaja,
  ErrorAlEditarCuentaDeCobro,
  ErrorAlEditarMedioDePago,
  ErrorAlListarCajas,
  ErrorAlListarCuentasDeCobro,
  ErrorAlReactivarCaja,
  ErrorAlReactivarMedioDePago,
  ErrorAlArrancarCajaFuerte,
  ErrorAlCrearCajaFuerte,
  ErrorAlListarCajasFuertes,
  ErrorAlAnularTraspasoDeCajaFuerte,
  ErrorAlContarCajaFuerte,
  ErrorAlVerElHistorialDeCajaFuerte,
  ErrorAlTraspasarCajaFuerte,
  ErrorDeImputacionDeLaSalida,
} from "../modulos/caja/publico";
import type { Resultado } from "../primitivas/resultado/resultado";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errDelRechazo,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import type { ErrorDeEntrada } from "./entradas-de-facturacion-lectura";

/**
 * De un error de la configuración de caja (medios de pago) al código público que sale a la pantalla (ADR-016). Dos respuestas, solo las que la maqueta
 * aprobada del 09/11/2026 tiene con texto: «Ya existe un medio con ese nombre» para el nombre repetido (también si el que lo tiene está desactivado: sigue
 * existiendo) y el genérico «Esta acción no está permitida» para todo lo demás que el dominio rechaza (el tipo o el nombre inválidos, el efectivo que no se
 * desactiva ni se repite, el medio que no existe, la versión vieja, un dato que el medio no admite). El guard, la empresa que no opera y la base ya traen su
 * propio código y pasan SIN CAMBIOS. Es exhaustiva por tipo: un error nuevo del dominio no compila hasta que se le dé su código.
 * La operación de la caja (abrir, cerrar, movimientos, ajustes, anulaciones y sus lecturas, pantalla «Caja» del mostrador) usa la MISMA tabla: ninguna de sus reglas tiene
 * un texto aprobado propio, así que todas salen como el genérico (decisión del dueño del 15/11/2026, P5 de `textos-nuevos-pendientes.md`: «Esta acción no está permitida»);
 * lo que la pantalla necesita para guiar (si la caja está abierta, en cierre, la jornada) lo lee de las consultas, no del error.
 * Previene: que un error de caja salga crudo a la pantalla o que se invente un texto por cada regla del dominio.
 */

type ErrorDeCaja =
  | ErrorAlCrearMedioDePago
  | ErrorAlEditarMedioDePago
  | ErrorAlDesactivarMedioDePago
  | ErrorAlReactivarMedioDePago
  | ErrorAlCrearCuentaDeCobro
  | ErrorAlEditarCuentaDeCobro
  | ErrorAlCambiarElEstadoDeUnaCuentaDeCobro
  | ErrorAlListarCuentasDeCobro
  | ErrorAlCrearCaja
  | ErrorAlEditarCaja
  | ErrorAlDesactivarCaja
  | ErrorAlReactivarCaja
  | ErrorAlListarCajas
  | ErrorAlAbrirSesion
  | ErrorAlIniciarCierre
  | ErrorAlCancelarCierre
  | ErrorAlCerrarSesion
  | ErrorAlRegistrarMovimientoManual
  | ErrorAlRegistrarAjuste
  | ErrorAlAnularMovimientoDeCaja
  | ErrorAlDevolverDinero
  | ErrorAlAnularDevolucion
  | ErrorAlRegistrarIngresoDeDinero
  | ErrorAlAnularIngresoDeDinero
  | ErrorAlDevolverIngresoDeDinero
  | ErrorAlConsultarCobrosDevolubles
  | ErrorAlConsultarElEstadoDeLaCaja
  | ErrorAlVerLaUltimaSesion
  | ErrorAlConsultarOpcionesDeApertura
  | ErrorAlResumirSesion
  | ErrorAlListarMovimientos
  | ErrorAlPrepararCierre
  | ErrorDeImputacionDeLaSalida
  | ErrorAlCrearCajaFuerte
  | ErrorAlArrancarCajaFuerte
  | ErrorAlTraspasarCajaFuerte
  | ErrorAlListarCajasFuertes
  | ErrorAlContarCajaFuerte
  | ErrorAlAnularTraspasoDeCajaFuerte
  | ErrorAlVerElHistorialDeCajaFuerte;

/** Los errores del dominio que son un texto propio de caja (los motivos del guard y los códigos de otros módulos tienen el suyo). */
type ErrorPropio = Exclude<Extract<ErrorDeCaja, string>, MotivoDeRechazo>;

const CODIGO_DE_ERROR_PROPIO: Readonly<Record<ErrorPropio, CodigoDeCaja | CodigoDeCierre>> = {
  MEDIO_DUPLICADO: "CAJA_MEDIO_REPETIDO",
  MEDIO_INACTIVO_CON_ESE_NOMBRE: "CAJA_MEDIO_REPETIDO",
  CUENTA_DUPLICADA: "CAJA_CUENTA_REPETIDA",
  CAJA_DUPLICADA: "CAJA_CAJA_REPETIDA",
  CAJA_INACTIVA_CON_ESE_NOMBRE: "CAJA_CAJA_REPETIDA",
  IDENTIFICADOR_EXTERNO_INVALIDO: "CAJA_IDENTIFICADOR_INVALIDO",
  TIPO_DE_MEDIO_INVALIDO: "CAJA_ACCION_NO_PERMITIDA",
  NOMBRE_DE_MEDIO_INVALIDO: "CAJA_ACCION_NO_PERMITIDA",
  TIPO_DE_MEDIO_YA_EXISTE: "CAJA_ACCION_NO_PERMITIDA",
  EFECTIVO_NO_SE_DESACTIVA: "CAJA_ACCION_NO_PERMITIDA",
  MEDIO_NO_ENCONTRADO: "CAJA_ACCION_NO_PERMITIDA",
  VERSION_DESACTUALIZADA: "CAJA_ACCION_NO_PERMITIDA",
  TIPO_DE_CUENTA_INVALIDO: "CAJA_ACCION_NO_PERMITIDA",
  NOMBRE_DE_CUENTA_INVALIDO: "CAJA_ACCION_NO_PERMITIDA",
  NOMBRE_DE_CAJA_INVALIDO: "CAJA_ACCION_NO_PERMITIDA",
  CUENTA_DE_COBRO_NO_ENCONTRADA: "CAJA_ACCION_NO_PERMITIDA",
  CAJA_NO_ENCONTRADA: "CAJA_ACCION_NO_PERMITIDA",
  CAJA_CON_SESION_VIGENTE: "CAJA_ACCION_NO_PERMITIDA",
  SUCURSAL_NO_ENCONTRADA: "CAJA_ACCION_NO_PERMITIDA",
  SUCURSAL_INACTIVA: "CAJA_ACCION_NO_PERMITIDA",
  SUCURSAL_FUERA_DE_ALCANCE: "CAJA_ACCION_NO_PERMITIDA",
  // La operación de la caja: todos, el genérico.
  CLAVE_DE_IDEMPOTENCIA_INVALIDA: "CAJA_ACCION_NO_PERMITIDA",
  CLAVE_REUTILIZADA: "CAJA_ACCION_NO_PERMITIDA",
  IMPORTE_INVALIDO: "CAJA_ACCION_NO_PERMITIDA",
  MONEDA_NO_SOPORTADA: "CAJA_ACCION_NO_PERMITIDA",
  HORA_DE_CORTE_INVALIDA: "CAJA_ACCION_NO_PERMITIDA",
  ZONA_HORARIA_INVALIDA: "CAJA_ACCION_NO_PERMITIDA",
  INSTANTE_INVALIDO: "CAJA_ACCION_NO_PERMITIDA",
  JORNADA_EN_AUDITORIA: CODIGO_DE_JORNADA.JORNADA_EN_AUDITORIA,
  JORNADA_CERRADA: CODIGO_DE_JORNADA.JORNADA_CERRADA,
  CAJA_REQUERIDA: "CAJA_ACCION_NO_PERMITIDA",
  CAJA_INACTIVA: "CAJA_ACCION_NO_PERMITIDA",
  SESION_NO_ENCONTRADA: "CAJA_ACCION_NO_PERMITIDA",
  SESION_CERRADA: "CAJA_ACCION_NO_PERMITIDA",
  SESION_EN_CIERRE: "CAJA_ACCION_NO_PERMITIDA",
  SERVICIO_ABIERTO: "CAJA_SERVICIO_ABIERTO",
  FALTA_EXPLICAR_LA_DIFERENCIA: "CAJA_FALTA_EXPLICAR_LA_DIFERENCIA",
  FALTA_CONFIRMAR_EL_CONTEO: "CAJA_FALTA_CONFIRMAR_EL_CONTEO",
  CONTEO_CAMBIO: "CAJA_CONTEO_CAMBIO",
  MOTIVO_INVALIDO: "CAJA_ACCION_NO_PERMITIDA",
  CONFORME_NO_ADMITIDO_EN_EFECTIVO: "CAJA_ACCION_NO_PERMITIDA",
  CONTEO_DE_EFECTIVO_FALTANTE: "CAJA_ACCION_NO_PERMITIDA",
  CONTEO_DUPLICADO: "CAJA_ACCION_NO_PERMITIDA",
  CONTEO_DE_MEDIO_AJENO: "CAJA_ACCION_NO_PERMITIDA",
  OBSERVACION_INVALIDA: "CAJA_ACCION_NO_PERMITIDA",
  MOVIMIENTO_NO_ENCONTRADO: "CAJA_ACCION_NO_PERMITIDA",
  MOVIMIENTO_NO_ANULABLE: "CAJA_ACCION_NO_PERMITIDA",
  MOVIMIENTO_YA_ANULADO: "CAJA_ACCION_NO_PERMITIDA",
  MOVIMIENTO_CON_DEVOLUCION: "CAJA_ACCION_NO_PERMITIDA",
  MOVIMIENTO_DE_COMPRAS: "CAJA_SE_ANULA_EN_COMPRAS",
  MOVIMIENTO_DE_OTRA_PERSONA: "CAJA_ACCION_NO_PERMITIDA",
  CORRIGE_JORNADA_NO_ADMITIDO: "CAJA_ACCION_NO_PERMITIDA",
  JORNADA_A_CORREGIR_NO_ENCONTRADA: "CAJA_ACCION_NO_PERMITIDA",
  JORNADA_A_CORREGIR_NO_CERRADA: "CAJA_ACCION_NO_PERMITIDA",
  JORNADA_A_CORREGIR_NO_ANTERIOR: "CAJA_ACCION_NO_PERMITIDA",
  MEDIO_INACTIVO: "CAJA_ACCION_NO_PERMITIDA",
  CUENTA_DE_COBRO_NO_ADMITIDA: "CAJA_ACCION_NO_PERMITIDA",
  CUENTA_DE_COBRO_DE_OTRA_SUCURSAL: "CAJA_ACCION_NO_PERMITIDA",
  CUENTA_DE_COBRO_INACTIVA: "CAJA_ACCION_NO_PERMITIDA",
  CUENTA_DE_COBRO_INCOMPATIBLE: "CAJA_ACCION_NO_PERMITIDA",
  CURSOR_INVALIDO: "CAJA_ACCION_NO_PERMITIDA",
  LIMITE_INVALIDO: "CAJA_ACCION_NO_PERMITIDA",
  // Devolver lo cobrado de un ticket y anular la devolución (hoja de la ficha del ticket): sin texto aprobado propio, todos el genérico.
  LINEAS_INVALIDAS: "CAJA_ACCION_NO_PERMITIDA",
  LINEA_REPETIDA: "CAJA_ACCION_NO_PERMITIDA",
  DEVOLUCION_SUPERA_LO_COBRADO: "CAJA_DEVOLUCION_SUPERA_LO_COBRADO",
  CAJA_DE_OTRA_SUCURSAL: "CAJA_ACCION_NO_PERMITIDA",
  COBRANZA_NO_ENCONTRADA: "CAJA_ACCION_NO_PERMITIDA",
  COBRANZA_DE_OTRA_SUCURSAL: "CAJA_ACCION_NO_PERMITIDA",
  SIN_COBRO_PARA_DEVOLVER: "CAJA_ACCION_NO_PERMITIDA",
  DEVOLUCION_NO_ENCONTRADA: "CAJA_ACCION_NO_PERMITIDA",
  DEVOLUCION_YA_ANULADA: "CAJA_ACCION_NO_PERMITIDA",
  DEVOLUCION_DE_TICKET_ANULADO: "CAJA_ACCION_NO_PERMITIDA",
  DEVOLUCION_NO_DISPONIBLE: "CAJA_ACCION_NO_PERMITIDA",
  DEVOLUCION_REQUIERE_NOTA_DE_CREDITO: "CAJA_DEVOLUCION_REQUIERE_NOTA_DE_CREDITO",
  MEDIO_NO_ADMITIDO: "CAJA_ACCION_NO_PERMITIDA",
  // El ingreso de dinero sin ticket y su anulación (PR-E1): sin texto aprobado propio, todos el genérico.
  TERCERO_INVALIDO: "CAJA_ACCION_NO_PERMITIDA",
  CONCEPTO_INVALIDO: "CAJA_ACCION_NO_PERMITIDA",
  COBROS_INVALIDOS: "CAJA_ACCION_NO_PERMITIDA",
  ORIGEN_INVALIDO: "CAJA_ACCION_NO_PERMITIDA",
  INGRESO_NO_ENCONTRADO: "CAJA_ACCION_NO_PERMITIDA",
  INGRESO_YA_ANULADO: "CAJA_ACCION_NO_PERMITIDA",
  INGRESO_CON_DEVOLUCION: "CAJA_ACCION_NO_PERMITIDA",
  // Devolver un ingreso de dinero (T1a): sin pantalla ni texto aprobado propio, el genérico.
  INGRESO_DE_OTRA_SUCURSAL: "CAJA_ACCION_NO_PERMITIDA",
  // T1b (DEC-CCL-013): el ingreso de una cobranza a cuenta se anula desde Cuenta corriente; sin texto propio aprobado, el genérico.
  INGRESO_DE_CUENTA_CORRIENTE: "CAJA_ACCION_NO_PERMITIDA",
  // CCB-1 (DEC-CVC-022): un cobro vinculado a un comprobante cargado no se anula; sin texto propio aprobado, el genérico.
  COBRO_CON_FACTURA_VINCULADA: "CAJA_ACCION_NO_PERMITIDA",
  // El piso de cero del efectivo (DEC-CAJ-100/103): texto aprobado propio, con el motivo corregible (pagar por otro medio o abrir con más fondo).
  CAJA_SIN_EFECTIVO_SUFICIENTE: "CAJA_SIN_EFECTIVO_SUFICIENTE",
  // La imputación de una salida de gasto (GS-CAJA): sin texto propio aprobado, el genérico.
  RUBRO_OBLIGATORIO: "CAJA_ACCION_NO_PERMITIDA",
  RUBRO_NO_ADMITIDO: "CAJA_ACCION_NO_PERMITIDA",
  RUBRO_NO_ENCONTRADO: "CAJA_ACCION_NO_PERMITIDA",
  RUBRO_INACTIVO: "CAJA_ACCION_NO_PERMITIDA",
  // La caja fuerte (E1b-1): sacar más de lo que hay tiene texto propio aprobado (DEC-CAJ-132); el resto, el genérico.
  CAJA_FUERTE_SIN_SALDO_SUFICIENTE: "CAJA_FUERTE_SIN_SALDO_SUFICIENTE",
  CAJA_FUERTE_DUPLICADA: "CAJA_ACCION_NO_PERMITIDA",
  CAJA_FUERTE_NO_ENCONTRADA: "CAJA_ACCION_NO_PERMITIDA",
  CAJA_FUERTE_YA_ARRANCADA: "CAJA_ACCION_NO_PERMITIDA",
  CAJA_FUERTE_SIN_SALDO_INICIAL: "CAJA_ACCION_NO_PERMITIDA",
  CAJA_FUERTE_SALDO_CAMBIO: "CAJA_FUERTE_SALDO_CAMBIO",
  SENTIDO_INVALIDO: "CAJA_ACCION_NO_PERMITIDA",
  // Los devuelve el puerto de ingreso a quien anula un pago en Compras; desde Caja no se llega.
  PAGO_SIN_EGRESO_DE_CAJA: "CAJA_ACCION_NO_PERMITIDA",
  EGRESO_DE_CAJA_SE_PUEDE_ANULAR: "CAJA_ACCION_NO_PERMITIDA",
  EGRESO_DE_CAJA_YA_ANULADO: "CAJA_ACCION_NO_PERMITIDA",
  INGRESO_NO_COINCIDE_CON_EL_EGRESO: "CAJA_ACCION_NO_PERMITIDA",
};

/** Los errores con forma de objeto que son del negocio y no tienen texto propio: el dato que el medio no admite, los límites del plan (la caja de más) y los de la operación de la caja. Todos, el genérico. */
const CODIGOS_DE_OBJETO_GENERICOS: ReadonlySet<string> = new Set([
  "DATO_NO_ADMITIDO_POR_EL_MEDIO",
  "LIMITE_DEL_PLAN",
  "FUNCION_NO_INCLUIDA",
  // La operación de la caja: la caja ya tenía sesión (dos aperturas a la vez: una abre y la otra recibe esto), un conteo mal formado o incompleto, un cobro que no se anula.
  "CAJA_YA_ABIERTA",
  "CONTEO_INVALIDO",
  "CONTEO_O_CONFORME_FALTANTE",
  "MOVIMIENTO_CON_ORIGEN",
]);

/** El control que pide confirmar un ingreso sin decir quién pagó (catálogo de controles). */
export const CONTROL_DE_INGRESO_SIN_IDENTIFICAR = "caja.ingreso_sin_identificar";

/** «Registrar igual» de la pantalla: confirma el aviso de la caja en negativo (C10). Sin él no viaja nada y el servidor avisa. */
export const confirmacionDeEfectivoNegativo = (
  confirma: boolean | undefined,
): Readonly<{ confirmaciones?: readonly string[] }> =>
  confirma === true ? { confirmaciones: [CONTROL_DE_EFECTIVO_NEGATIVO] } : {};

/** El error del caso de uso tal como lo entiende `aRespuesta`: un código público de caja o, si no es de caja, el mismo error. */
export function traducirErrorDeCaja(error: unknown): unknown {
  if (typeof error === "string" && Object.hasOwn(CODIGO_DE_ERROR_PROPIO, error)) {
    return { codigo: CODIGO_DE_ERROR_PROPIO[error as ErrorPropio] };
  }
  // El tope del ticket viaja con sus importes: el texto dice cuánto se puede devolver.
  if (
    typeof error === "object" &&
    error !== null &&
    (error as { error?: unknown }).error === "DEVOLUCION_SUPERA_EL_TOPE"
  ) {
    return {
      codigo: "CAJA_DEVOLUCION_SUPERA_EL_TOPE" satisfies CodigoDeCaja,
      parametros: (error as { parametros?: unknown }).parametros,
    };
  }
  // El ingreso sin decir quién pagó no es un fallo: el control pide confirmar y la pantalla ofrece «Confirmar».
  if (
    typeof error === "object" &&
    error !== null &&
    (error as { codigo?: unknown }).codigo === "CONTROL_REQUIERE_CONFIRMACION" &&
    (error as { control?: unknown }).control === CONTROL_DE_INGRESO_SIN_IDENTIFICAR
  ) {
    return { codigo: "CAJA_INGRESO_SIN_IDENTIFICAR" satisfies CodigoDeCaja };
  }
  // Devolver con la caja contándose o ya cerrada: sin traducir, la pantalla lo tomaba como inesperado y quedaba «Verificando…» sin fin. Textos ya aprobados de Ventas (los mismos que usa la cuenta de la estadía).
  const estadoDeLaCaja = (error as { codigo?: unknown } | null | undefined)?.codigo;
  if (estadoDeLaCaja === "CAJA_EN_CIERRE") return { codigo: "VENTAS_CAJA_EN_CIERRE" };
  if (estadoDeLaCaja === "SIN_SESION_ABIERTA") return { codigo: "VENTAS_CAJA_CERRADA" };
  // La caja quedaría bajo cero: tampoco es un fallo, avisa con el importe y la pantalla ofrece «Registrar igual».
  if (
    typeof error === "object" &&
    error !== null &&
    (error as { codigo?: unknown }).codigo === "CONTROL_REQUIERE_CONFIRMACION" &&
    (error as { control?: unknown }).control === CONTROL_DE_EFECTIVO_NEGATIVO
  ) {
    const { parametros } = error as { parametros?: unknown };
    // Conteo ciego: sin el importe, que dejaría deducir lo esperado.
    return parametros === undefined
      ? { codigo: "CAJA_EFECTIVO_NEGATIVO_A_CIEGAS" satisfies CodigoDeCaja }
      : { codigo: "CAJA_EFECTIVO_NEGATIVO_AVISA" satisfies CodigoDeCaja, parametros };
  }
  if (
    typeof error === "object" &&
    error !== null &&
    CODIGOS_DE_OBJETO_GENERICOS.has(String((error as { codigo?: unknown }).codigo))
  ) {
    return { codigo: "CAJA_ACCION_NO_PERMITIDA" satisfies CodigoDeCaja };
  }
  return error;
}

/**
 * Lo que tienen en común las acciones de la web de la configuración de caja: leer el pedido, correr el caso de uso o la consulta con el contexto del
 * servidor y traducir el resultado. Un pedido sin la forma pedida es el genérico (no hay un texto por campo en la maqueta); una excepción sale sin detalle
 * y con referencia. Un solo lugar: que cada pantalla de caja no lo escriba a su manera.
 */
export async function accionDeCaja<E, S, D>(
  respuesta: DependenciasDeRespuesta,
  crudo: unknown,
  leer: (crudo: unknown) => Resultado<E, ErrorDeEntrada>,
  correr: (entrada: E) => Promise<Resultado<S, unknown>>,
  presentar: (salida: S) => D,
): Promise<Respuesta<D>> {
  const entrada = leer(crudo);
  if (!entrada.ok) return { ok: false, error: errorDeCodigo("CAJA_ACCION_NO_PERMITIDA") };
  try {
    const resultado = await correr(entrada.valor);
    return aRespuesta(
      resultado.ok
        ? resultado
        : errDelRechazo(respuesta, "caja", resultado.error, traducirErrorDeCaja),
      respuesta,
      presentar,
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, respuesta);
  }
}
