import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { aRespuestaDeExcepcion } from "./a-respuesta";
import { leerElPedidoDeBajaDeFeriado, leerElPedidoDeCargaDeFeriado } from "./entradas-de-tarifas";
import {
  accionDeReservas,
  respuestaGenericaDeReservas,
  traducirErrorDeTarifas,
} from "./errores-de-reservas";
import { rechazo, type DependenciasDeTarifasWeb } from "./tarifas-web";

/**
 * Los «Feriados» de la pantalla «Tarifas» (P4a; maqueta aprobada, DEC-RES-077): los de la sucursal de trabajo, a mano (DEC-RES-054). La sucursal la fija el servidor (sin ella, cierra) y el permiso
 * lo decide cada caso de uso. Chequeo: `test/integracion/tarifas-web.test.ts`.
 */
export type FeriadoParaLaPantalla = Readonly<{ id: string; fecha: string; nombre: string }>;

/** Los feriados vigentes de la sucursal de trabajo, por fecha. Es una LECTURA. */
export async function verLosFeriados(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Respuesta<readonly FeriadoParaLaPantalla[]>> {
  if (sucursalId === "") return respuestaGenericaDeReservas();
  try {
    const r = await d.consultas().listarFeriados(contexto, { sucursalId });
    if (!r.ok) return rechazo(d, r.error);
    return {
      ok: true,
      dato: r.valor
        .map((f) => ({ id: f.id, fecha: String(f.fecha), nombre: f.nombre }))
        .sort((a, b) => a.fecha.localeCompare(b.fecha)),
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

export function agregarElFeriado(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ feriadoId: string; yaExistia: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeCargaDeFeriado,
    (p) =>
      d.casosDeUso().cargarFeriado(contexto, {
        id: p.claveDeCreacion,
        sucursalId,
        fecha: p.fecha,
        nombre: p.nombre,
      }),
    (s) => ({ feriadoId: s.feriado.id, yaExistia: s.yaExistia }),
    traducirErrorDeTarifas,
  );
}

export function darDeBajaElFeriado(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ feriadoId: string; yaEstaba: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeBajaDeFeriado,
    (p) => d.casosDeUso().darDeBajaFeriado(contexto, { feriadoId: p.feriadoId, sucursalId }),
    (s) => ({ feriadoId: s.feriado.id, yaEstaba: s.yaEstaba }),
    traducirErrorDeTarifas,
  );
}
