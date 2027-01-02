import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { CodigoDeReservas } from "../capacidades/experiencia/respuesta-de-reservas";
import type { ErrorDeAgencias } from "../modulos/agencias/publico";
import type { Resultado } from "../primitivas/resultado/resultado";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errDelRechazo,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import type { ErrorDeEntrada } from "./entradas-de-facturacion-lectura";

/**
 * De un error de Agencias al código público de la pantalla (ADR-016). Lista de permitidos: solo las situaciones con texto propio (cada una dice su salida, DEC-PAN-138); los motivos del guard, la empresa que
 * no opera y la base pasan sin cambios; cualquier otro error del módulo sale con el genérico. Previene: que un rechazo de negocio salga como un fallo inesperado. Chequeo: `errores-de-agencias.test.ts`.
 */
const CON_TEXTO_PROPIO: Readonly<
  Partial<Record<Extract<ErrorDeAgencias, string>, CodigoDeReservas>>
> = {
  AGENCIA_REPETIDA: "AGENCIAS_REPETIDA",
  AGENCIA_INACTIVA: "AGENCIAS_INACTIVA",
  PORCENTAJE_INVALIDO: "AGENCIAS_PORCENTAJE",
  VERSION_DESACTUALIZADA: "AGENCIAS_CAMBIO",
  RESERVA_NO_VIGENTE: "AGENCIAS_RESERVA_NO_VIGENTE",
  AGENCIA_LIQUIDADA: "AGENCIAS_LIQUIDADA",
  NADA_PARA_LIQUIDAR: "AGENCIAS_SIN_HABITACIONES",
  ESTADIA_SIN_SALIDA: "AGENCIAS_SIN_HABITACIONES",
  ESTADIA_SIN_ESA_AGENCIA: "AGENCIAS_SIN_HABITACIONES",
  ESTADIA_YA_LIQUIDADA: "AGENCIAS_YA_LIQUIDADA",
  ESTADIA_SIN_PRECIO: "AGENCIAS_SIN_PRECIO",
  IMPORTE_CAMBIO: "AGENCIAS_IMPORTE_CAMBIO",
  MOTIVO_INVALIDO: "AGENCIAS_MOTIVO",
};

/** Los errores del módulo que no tienen texto propio; el resto (guard, empresa, base) tiene su propio camino. */
const DEL_MODULO = new Set([
  "IDENTIFICADOR_INVALIDO",
  "SUCURSAL_FUERA_DE_ALCANCE",
  "IMPORTE_INVALIDO",
  "CLAVE_REUTILIZADA",
  "CLIENTE_INVALIDO",
  "AGENCIA_NO_ENCONTRADA",
  "ESTADIA_NO_ENCONTRADA",
  "LIQUIDACION_NO_ENCONTRADA",
]);

export function traducirErrorDeAgencias(error: unknown): unknown {
  if (typeof error !== "string") return error;
  const propio = CON_TEXTO_PROPIO[error as Extract<ErrorDeAgencias, string>];
  if (propio !== undefined) return { codigo: propio };
  return DEL_MODULO.has(error) ? { codigo: "CATALOGO_ACCION_NO_PERMITIDA" } : error;
}

/** Lo común a las acciones y lecturas web de Agencias: la forma del pedido, el caso de uso y la traducción. Una excepción sale sin detalle y con referencia. */
export async function correrEnAgencias<E, S, D>(
  respuesta: DependenciasDeRespuesta,
  pedido: Resultado<E, ErrorDeEntrada>,
  hacer: (pedido: E) => Promise<Resultado<S, unknown>>,
  presentar: (salida: S) => D,
): Promise<Respuesta<D>> {
  if (!pedido.ok) return { ok: false, error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") };
  try {
    const hecho = await hacer(pedido.valor);
    return aRespuesta(
      hecho.ok ? hecho : errDelRechazo(respuesta, "agencias", hecho.error, traducirErrorDeAgencias),
      respuesta,
      presentar,
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, respuesta);
  }
}
