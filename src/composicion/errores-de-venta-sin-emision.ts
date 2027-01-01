import type { Respuesta } from "../capacidades/experiencia/respuesta";
import { CODIGOS_PUBLICOS, errorDeCodigo } from "../capacidades/experiencia/respuesta";
import type { CodigoDeVentaSinEmision } from "../capacidades/experiencia/respuesta-de-venta-sin-emision";
import type { MotivoDeRechazo } from "../capacidades/permisos/guard";
import type { ErrorDeVentaSinEmision } from "../modulos/venta_sin_emision/publico";
import type { Resultado } from "../primitivas/resultado/resultado";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errDelRechazo,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import type { ErrorDeEntrada } from "./entradas-de-facturacion-lectura";

/**
 * De un error de «Comprobantes de venta cargados» al código público que sale a la pantalla (ADR-016; CVC-3a). Dos respuestas con texto propio, las que la maqueta aprobada (v14, DEC-CVC-012) redacta:
 * el número de un punto externo que ya es el de un punto del sistema (F8) y el concepto con nombre repetido. TODO lo demás que el dominio rechaza sale como el genérico «Esta acción no está permitida»
 * (dueño, 30/10/2026, interfaz sobria: genérico antes que uno por acción). El guard, la empresa que no opera y la base ya traen su propio código y pasan SIN CAMBIOS. Los errores del módulo van en una
 * tabla exhaustiva por tipo: un error nuevo del módulo no compila hasta que se le dé su código.
 * Previene: que un error del módulo salga como un fallo inesperado, o que se invente un texto por cada regla del dominio. Chequeo: `errores-de-venta-sin-emision.test.ts`.
 */

type ErrorPropio = Exclude<Extract<ErrorDeVentaSinEmision, string>, MotivoDeRechazo>;

const CODIGO_DE_ERROR_PROPIO: Readonly<
  Record<
    ErrorPropio,
    CodigoDeVentaSinEmision | "FISCAL_SUCURSAL_NO_ELEGIDA" | "FISCAL_VERSION_DESACTUALIZADA"
  >
> = {
  ALICUOTA_INVALIDA: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  CAE_INVALIDO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  CLAVE_INVALIDA: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  COMPROBANTE_ILEGIBLE: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  // CVC-5: la exportación con más filas que el tope sale con el genérico (sin texto aprobado para «demasiado grande»).
  EXPORTACION_DEMASIADO_GRANDE: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  CLAVE_REUTILIZADA: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  // CVC-7b: sin texto aprobado todavía (los textos de la importación son de 7c): salen con el genérico.
  ARCHIVO_INVALIDO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  ARCHIVO_DISTINTO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  IMPORTACION_NO_ENCONTRADA: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  CLIENTE_NO_ENCONTRADO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  COBROS_INVALIDOS: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  // El cobro cambió mientras se miraba (se anuló, se devolvió o ya no alcanza): «Los datos cambiaron mientras los mirabas…».
  COBRO_ANULADO: "FISCAL_VERSION_DESACTUALIZADA",
  COBRO_DE_CUENTA_CORRIENTE: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  COBRO_DEVUELTO: "FISCAL_VERSION_DESACTUALIZADA",
  COBRO_DE_VENTA_FACTURADA: "VENTA_SIN_EMISION_COBRO_DE_VENTA_FACTURADA",
  COBRO_EXCEDE_EL_TOTAL: "FISCAL_VERSION_DESACTUALIZADA",
  COBRO_DE_OTRA_SUCURSAL: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  COBRO_EXCEDIDO: "FISCAL_VERSION_DESACTUALIZADA",
  COBRO_INVALIDO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  COBRO_NO_ENCONTRADO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  COBRO_YA_VINCULADO: "VENTA_SIN_EMISION_COBRO_YA_VINCULADO",
  COBRO_EN_NOTA_DE_CREDITO: "VENTA_SIN_EMISION_COBRO_EN_NOTA_DE_CREDITO",
  COMPROBANTE_ANULADO: "VENTA_SIN_EMISION_YA_ANULADO",
  COMPROBANTE_NO_ENCONTRADO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  COMPROBANTE_NO_PENDIENTE: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  COMPROBANTE_NO_VIGENTE: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  // 0242: la cuenta corriente de las facturas cargadas; sin texto propio (interfaz sobria).
  COMPROBANTE_EN_CUENTA_CORRIENTE: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  CLIENTE_SIN_CUENTA_HABILITADA: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  CUENTA_SUSPENDIDA: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  CARGO_CON_COBRANZAS: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  CARGO_NO_ASENTADO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  FALTA_ELEGIR_TICKETS: "VENTA_SIN_EMISION_FALTA_ELEGIR_TICKETS",
  TICKET_NO_DISPONIBLE: "VENTA_SIN_EMISION_TICKET_NO_DISPONIBLE",
  FACTURA_MENOR_QUE_TICKETS: "VENTA_SIN_EMISION_FACTURA_MENOR_QUE_TICKETS",
  COMPROBANTE_QUEDARIA_SIN_COBROS: "VENTA_SIN_EMISION_UNICO_COBRO",
  COMPROBANTE_YA_COMPLETADO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  CONCEPTO_INACTIVO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  CONCEPTO_NOMBRE_INVALIDO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  CONCEPTO_NO_ENCONTRADO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  CONCEPTO_YA_EXISTE: "VENTA_SIN_EMISION_CONCEPTO_YA_EXISTE",
  CONSUMIDOR_FINAL_SOBRE_EL_TOPE: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  CURSOR_INVALIDO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  DEMASIADAS_LINEAS: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  EMISOR_NO_ENCONTRADO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  FACTURA_ASOCIADA_NO_ADMITIDA: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  FACTURA_ASOCIADA_REQUERIDA: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  FACTURA_CON_NOTAS_VIGENTES: "VENTA_SIN_EMISION_FACTURA_CON_NOTAS",
  FECHA_FUERA_DE_RANGO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  FECHA_INVALIDA: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  FILTRO_INVALIDO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  IDENTIFICADOR_INVALIDO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  IMPORTE_CUBIERTO_INVALIDO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  IMPORTE_INVALIDO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  LETRA_NO_PERMITIDA: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  LETRA_NO_VERIFICABLE: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  LIMITE_INVALIDO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  LINEAS_NO_CIERRAN: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  MEDIO_DE_PAGO_NO_VALIDO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  MOTIVO_INVALIDO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  NOTA_DE_CREDITO_SUPERA_EL_SALDO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  NOTA_NO_CORRESPONDE_A_SU_FACTURA: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  NUMERO_DE_COMPROBANTE_INVALIDO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  NUMERO_INICIAL_CONGELADO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  NUMERO_INICIAL_INVALIDO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  NUMERO_INICIAL_NO_ENCONTRADO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  NUMERO_YA_CARGADO: "VENTA_SIN_EMISION_NUMERO_YA_CARGADO",
  PERIODO_DE_SERVICIO_INVALIDO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  PUNTO_DEL_SISTEMA_ACTIVO: "VENTA_SIN_EMISION_PUNTO_DEL_SISTEMA",
  PUNTO_INACTIVO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  PUNTO_NO_ENCONTRADO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  PUNTO_NUMERO_INVALIDO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  PUNTO_YA_EXISTE: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  RECEPTOR_INVALIDO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  RECEPTOR_SIN_CUIT: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  REFERENCIA_INVALIDA: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  SIN_LINEAS: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  SUCURSAL_FUERA_DE_ALCANCE: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  // CVC-3b-2: la lista sin sucursal usa el código público que ya existe en Fiscal («Elegí una sucursal.»); no se duplica la clave.
  SUCURSAL_NO_ELEGIDA: "FISCAL_SUCURSAL_NO_ELEGIDA",
  SUCURSAL_NO_ENCONTRADA: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  TIPO_INVALIDO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  TOPE_NO_DISPONIBLE: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  TOTAL_FUERA_DE_RANGO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  TOTAL_NO_CUADRA: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  // Sin texto nuevo (ficha CVC-3d §5): el aviso de Fiscal, «Los datos cambiaron mientras los mirabas…».
  VERSION_DESACTUALIZADA: "FISCAL_VERSION_DESACTUALIZADA",
  VINCULO_NO_ENCONTRADO: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
};

const GENERICO = {
  codigo: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA" satisfies CodigoDeVentaSinEmision,
} as const;

/** El error del caso de uso o de la consulta tal como lo entiende `aRespuesta`: un código público del módulo o, si no es del módulo, el mismo error si ya es un código conocido; si no, el genérico. */
export function traducirErrorDeVentaSinEmision(error: unknown): unknown {
  if (typeof error === "string") {
    if (Object.hasOwn(CODIGO_DE_ERROR_PROPIO, error)) {
      return { codigo: CODIGO_DE_ERROR_PROPIO[error as ErrorPropio] };
    }
    return Object.hasOwn(CODIGOS_PUBLICOS, error) ? error : GENERICO;
  }
  if (
    typeof error === "object" &&
    error !== null &&
    typeof (error as { error?: unknown }).error === "string"
  ) {
    return GENERICO;
  }
  return error;
}

/**
 * Lo que tienen en común las acciones de la web de «Comprobantes de venta cargados»: leer el pedido, correr el caso de uso o la consulta con el contexto del servidor y traducir el resultado. Un pedido
 * sin la forma pedida es el genérico; una excepción sale sin detalle y con referencia. Un solo lugar: que cada pantalla del módulo no lo escriba a su manera.
 */
export async function accionDeVentaSinEmision<E, S, D>(
  respuesta: DependenciasDeRespuesta,
  crudo: unknown,
  leer: (crudo: unknown) => Resultado<E, ErrorDeEntrada>,
  correr: (entrada: E) => Promise<Resultado<S, unknown>>,
  presentar: (salida: S) => D,
): Promise<Respuesta<D>> {
  const entrada = leer(crudo);
  if (!entrada.ok)
    return { ok: false, error: errorDeCodigo("VENTA_SIN_EMISION_ACCION_NO_PERMITIDA") };
  try {
    const resultado = await correr(entrada.valor);
    return aRespuesta(
      resultado.ok
        ? resultado
        : errDelRechazo(
            respuesta,
            "venta_sin_emision",
            resultado.error,
            traducirErrorDeVentaSinEmision,
          ),
      respuesta,
      presentar,
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, respuesta);
  }
}
