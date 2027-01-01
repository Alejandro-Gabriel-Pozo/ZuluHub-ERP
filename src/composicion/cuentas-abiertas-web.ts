import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { aRespuestaDeExcepcion } from "./a-respuesta";
import type { CuentasAbiertas } from "../capacidades/experiencia/vista-de-cuentas-abiertas";
import type { crearVerLasCuentasAbiertas } from "./cuentas-abiertas";
import { respuestaGenericaDeReservas } from "./errores-de-reservas";
import { conError, type DependenciasDeReservasWeb } from "./reservas-web-listas";

export type DependenciasDeCuentasAbiertasWeb = Pick<DependenciasDeReservasWeb, "respuesta"> &
  Readonly<{ cuentasAbiertas: () => ReturnType<typeof crearVerLasCuentasAbiertas> }>;

/**
 * La pantalla «Cuentas abiertas» de la sucursal de trabajo. Es una LECTURA. El cursor viene de la dirección y la consulta lo valida de nuevo; solo mueve dentro de la misma empresa y sucursal.
 * Sin sucursal cierra con el genérico, nunca «todas».
 */
export async function verLasCuentasAbiertas(
  d: DependenciasDeCuentasAbiertasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  despuesDe: Readonly<{ entrada: string; estadiaId: string }> | undefined,
): Promise<Respuesta<CuentasAbiertas>> {
  if (sucursalId === "") return respuestaGenericaDeReservas();
  try {
    const lista = await d.cuentasAbiertas()(contexto, { sucursalId, despuesDe });
    return lista.ok ? { ok: true, dato: lista.valor } : conError(lista.error, d);
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
