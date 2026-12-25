import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { ConsultasDeIdentidad } from "../modulos/identidad/publico";
import type { ConsultasDeSalon } from "../modulos/salon/publico";
import { hoyEnArgentina } from "../primitivas/tiempo/fecha-civil-hasta-hoy";
import { aRespuestaDeExcepcion, errorAPublico, type DependenciasDeRespuesta } from "./a-respuesta";
import { respuestaGenericaDeSalon, traducirErrorDeSalon } from "./errores-de-salon";

/**
 * La pantalla del reporte de cuentas cerradas sin consumo (DEC-SAL-021): cuántas por jornada y persona, de la sucursal de trabajo. Solo lee. El permiso y el alcance los decide la consulta. Sin fechas, el mes
 * en curso. Sin sucursal cierra con el genérico, nunca «todas».
 *
 * El nombre de cada persona es el que el sistema muestra en «Usuarios» (su email) y exige `usuarios.ver`, como en «Cortesías»: sin ese permiso, o si la lectura falla, las filas salen sin nombre (`null`).
 */
export type DependenciasDeCerradasSinConsumoWeb = Readonly<{
  consultas: () => Pick<ConsultasDeSalon, "cerradasSinConsumo">;
  identidad: () => Pick<ConsultasDeIdentidad, "listarMiembros">;
  respuesta: DependenciasDeRespuesta;
}>;

export type CerradasParaLaPantalla = Readonly<{
  desde: string;
  hasta: string;
  filas: readonly Readonly<{ dia: string; persona: string | null; cuentas: number }>[];
  /** «Desde» posterior a «Hasta»: no hay reporte, pero el período vuelve para corregirlo (DEC-PAN-138). */
  fechasInvertidas?: true;
}>;

export async function verLasCerradasSinConsumo(
  d: DependenciasDeCerradasSinConsumoWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  pedido: Readonly<{ desde?: string | undefined; hasta?: string | undefined }>,
): Promise<Respuesta<CerradasParaLaPantalla>> {
  if (sucursalId === "") return respuestaGenericaDeSalon();
  const hoy = hoyEnArgentina(contexto.ahora);
  if (!hoy.ok) return respuestaGenericaDeSalon();
  const desde = pedido.desde || `${String(hoy.valor).slice(0, 7)}-01`;
  const hasta = pedido.hasta || String(hoy.valor);
  try {
    const reporte = await d.consultas().cerradasSinConsumo(contexto, { sucursalId, desde, hasta });
    if (!reporte.ok) {
      if (reporte.error === "FECHAS_INVERTIDAS") {
        return { ok: true, dato: { desde, hasta, filas: [], fechasInvertidas: true } };
      }
      return { ok: false, error: errorAPublico(traducirErrorDeSalon(reporte.error), d.respuesta) };
    }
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
          cuentas: f.cuentas,
        })),
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
