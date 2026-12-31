import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { parte } from "./calendario-web";
import { leerElPedidoDeRegistrarSalida } from "./entradas-de-la-reserva";
import { accionDeReservas } from "./errores-de-reservas";
import type { ResultadoDeUnaAccionDeLaReserva } from "./reserva-web";
import type { DependenciasDeReservasWeb } from "./reservas-web-listas";
import { esEstadiaDeLaSucursal, siEsDeLaSucursal } from "./reservas-web-pertenencia";

/**
 * La salida de una habitación desde la ficha de la reserva. Vive aparte de `reserva-web.ts` para probarse igual, con la base real. Con saldo sin cobrar avisa y deja seguir: no lo traba.
 */

/**
 * Registra la salida de una habitación en la casa (si es antes de lo previsto, el servidor acorta la estadía y libera las noches); repetirla es éxito sin escribir. Con saldo sin cobrar,
 * `saldoVisto` es lo que la persona vio al confirmar: si no coincide con lo que falta, no escribe.
 */
export function registrarLaSalida(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeUnaAccionDeLaReserva>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeRegistrarSalida,
    (p) =>
      siEsDeLaSucursal([() => esEstadiaDeLaSucursal(d, contexto, sucursalId, p.estadiaId)], () =>
        d.casosDeUso().registrarSalida(contexto, {
          estadiaId: p.estadiaId,
          saldoVisto: p.saldoVisto,
        }),
      ),
    (s) => ({ estadiaId: s.estadia.id, yaEstaba: s.yaEstaba }),
  );
}

/** El saldo sin cobrar de cada habitación en la casa; `saldo`: `null` para quien no puede ver cuentas. */
export type SaldoAlSalir = Readonly<{ saldo: string | null }>;

/** Las habitaciones que tienen algo sin cobrar, para mostrarlo ANTES de registrar la salida. Lo que no se pudo leer no sale: el caso de uso vuelve a calcularlo al registrar. */
export async function verLosSaldosAlSalir(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  estadiaIds: readonly string[],
): Promise<Readonly<Record<string, SaldoAlSalir>>> {
  const saldos: Record<string, SaldoAlSalir> = {};
  // De a una: cada lectura abre su transacción.
  for (const estadiaId of estadiaIds) {
    const aviso = await parte(d, () => d.consultas().avisoDeSalida(contexto, { estadiaId }));
    if (aviso !== null) saldos[estadiaId] = aviso;
  }
  return saldos;
}
