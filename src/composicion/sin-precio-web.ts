import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { ConsultasDeReservas } from "../modulos/reservas/publico";
import { aRespuestaDeExcepcion } from "./a-respuesta";
import { respuestaGenericaDeReservas } from "./errores-de-reservas";
import { conError, type DependenciasDeReservasWeb } from "./reservas-web-listas";

/**
 * La pantalla «Sin precio»: las reservas abiertas de la sucursal de trabajo a las que les falta el precio de alguna noche, para resolverlas antes de la salida (DEC-RES-094). Solo lee. El permiso
 * (`estadias.pactar_precio`) y el alcance los decide la consulta. Sin sucursal cierra con el genérico, nunca «todas».
 */
export type DependenciasDeSinPrecioWeb = Readonly<{
  consultas: () => Pick<ConsultasDeReservas, "estadiasSinPrecio">;
  respuesta: DependenciasDeReservasWeb["respuesta"];
}>;

export type SinPrecioParaLaPantalla = Readonly<{
  filas: readonly Readonly<{
    estadiaId: string;
    reservaId: string;
    habitacion: string;
    titular: string;
    entrada: string;
    salida: string;
  }>[];
}>;

export async function verLasSinPrecio(
  d: DependenciasDeSinPrecioWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Respuesta<SinPrecioParaLaPantalla>> {
  if (sucursalId === "") return respuestaGenericaDeReservas();
  try {
    const lista = await d.consultas().estadiasSinPrecio(contexto, { sucursalId });
    if (!lista.ok) return conError(lista.error, d);
    return { ok: true, dato: { filas: lista.valor } };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
