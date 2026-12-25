import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { ConsultasDeIdentidad } from "../modulos/identidad/publico";
import type { ConsultasDeReservas } from "../modulos/reservas/publico";
import { aRespuestaDeExcepcion } from "./a-respuesta";
import { respuestaGenericaDeReservas } from "./errores-de-reservas";
import { conError, hoyDe, type DependenciasDeReservasWeb } from "./reservas-web-listas";

/**
 * La pantalla «Cortesías»: las noches sin cargo por jornada y persona (DEC-RES-058 y 065), de la sucursal de trabajo. Solo lee. El permiso (`estadias.dar_cortesia`) y el alcance los decide la
 * consulta. Sin fechas, el mes en curso. Sin sucursal cierra con el genérico, nunca «todas».
 *
 * El nombre de cada persona es el que el sistema muestra en «Usuarios» (su email) y exige `usuarios.ver`, como siempre: sin ese permiso, o si la lectura falla, las filas salen sin nombre (`null`).
 */
export type DependenciasDeCortesiasWeb = Readonly<{
  consultas: () => Pick<ConsultasDeReservas, "cortesiasPorUsuarioYDia">;
  identidad: () => Pick<ConsultasDeIdentidad, "listarMiembros">;
  respuesta: DependenciasDeReservasWeb["respuesta"];
}>;

export type CortesiasParaLaPantalla = Readonly<{
  desde: string;
  hasta: string;
  filas: readonly Readonly<{ dia: string; persona: string | null; noches: number }>[];
  /** «Desde» posterior a «Hasta»: no hay reporte, pero el período vuelve para corregirlo (DEC-PAN-138). */
  fechasInvertidas?: true;
}>;

export async function verLasCortesias(
  d: DependenciasDeCortesiasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  pedido: Readonly<{ desde?: string | undefined; hasta?: string | undefined }>,
): Promise<Respuesta<CortesiasParaLaPantalla>> {
  if (sucursalId === "") return respuestaGenericaDeReservas();
  const hoy = hoyDe(contexto);
  if (!hoy.ok) return conError(hoy.error, d);
  const desde = pedido.desde || `${hoy.valor.slice(0, 7)}-01`;
  const hasta = pedido.hasta || hoy.valor;
  try {
    const reporte = await d
      .consultas()
      .cortesiasPorUsuarioYDia(contexto, { sucursalId, desde, hasta });
    if (reporte.ok === false && reporte.error === "FECHAS_INVERTIDAS") {
      return { ok: true, dato: { desde, hasta, filas: [], fechasInvertidas: true } };
    }
    if (!reporte.ok) return conError(reporte.error, d);
    const miembros =
      reporte.valor.length === 0 ? null : await d.identidad().listarMiembros(contexto);
    const nombres = new Map<string, string>(
      miembros?.ok === true ? miembros.valor.map((m) => [m.personaId, m.email]) : [],
    );
    return {
      ok: true,
      dato: {
        desde,
        hasta,
        filas: reporte.valor.map((f) => ({
          dia: f.dia,
          persona: nombres.get(f.personaId) ?? null,
          noches: f.noches,
        })),
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
