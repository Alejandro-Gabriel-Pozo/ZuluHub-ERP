import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { CodigoDeReservas } from "../capacidades/experiencia/respuesta-de-reservas";
import type { Resultado } from "../primitivas/resultado/resultado";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errDelRechazo,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import type { ErrorDeEntrada } from "./entradas-de-facturacion-lectura";
import { traducirErrorDeReservas } from "./errores-de-reservas";

/**
 * Los errores de las pantallas de Consultas que tienen texto propio, cada uno con su salida (DEC-PAN-138). Lo demás,
 * como en el resto de Reservas. Previene: que «otra persona la cambió» salga como si faltara un permiso.
 */
const CON_TEXTO_PROPIO: Readonly<
  Record<string, CodigoDeReservas | "FISCAL_VERSION_DESACTUALIZADA">
> = {
  CONSULTA_CAMBIADA: "RESERVAS_CONSULTA_CAMBIO",
  TRANSICION_NO_PERMITIDA: "RESERVAS_CONSULTA_CAMBIO",
  // Apareció (o dejó de estar) una ficha parecida mientras se miraba: nadie cambió la consulta (como en el cobro).
  HAY_FICHAS_PARECIDAS: "FISCAL_VERSION_DESACTUALIZADA",
  FICHA_ELEGIDA_NO_DISPONIBLE: "FISCAL_VERSION_DESACTUALIZADA",
  CONTACTO_INVALIDO: "RESERVAS_CONSULTA_CONTACTO",
  FECHA_EN_EL_PASADO: "RESERVAS_CONSULTA_FECHAS",
  RANGO_DE_NOCHES_INVALIDO: "RESERVAS_CONSULTA_FECHAS",
  PERSONAS_INVALIDAS: "RESERVAS_CONSULTA_PERSONAS",
  TITULAR_INVALIDO: "RESERVAS_CONSULTA_NOMBRE",
  NOTA_INVALIDA: "RESERVAS_CONSULTA_MENSAJE",
  MOTIVO_INVALIDO: "RESERVAS_CONSULTA_MOTIVO",
};

export function traducirErrorDeConsultas(error: unknown): unknown {
  return typeof error === "string" && Object.hasOwn(CON_TEXTO_PROPIO, error)
    ? { codigo: CON_TEXTO_PROPIO[error] }
    : traducirErrorDeReservas(error);
}

/** Lo común a las acciones y lecturas web de Consultas: la forma del pedido, el caso de uso y la traducción. */
export async function correrEnConsultas<E, S, D>(
  respuesta: DependenciasDeRespuesta,
  pedido: Resultado<E, ErrorDeEntrada>,
  hacer: (pedido: E) => Promise<Resultado<S, unknown>>,
  presentar: (salida: S) => D,
): Promise<Respuesta<D>> {
  if (!pedido.ok) return { ok: false, error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") };
  try {
    const hecho = await hacer(pedido.valor);
    return aRespuesta(
      hecho.ok
        ? hecho
        : errDelRechazo(respuesta, "reservas", hecho.error, traducirErrorDeConsultas),
      respuesta,
      presentar,
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, respuesta);
  }
}
