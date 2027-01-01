import type { Respuesta } from "../capacidades/experiencia/respuesta";
import { sumaDeImportes } from "../modulos/reservas/publico";
import { aRespuestaDeExcepcion } from "./a-respuesta";
import { verElFolioDeLaEstadia, type DependenciasDelFolioWeb } from "./folio-de-la-estadia-web";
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

/** Lo que de una estadía está a cuenta de otro y sin cobrar. `importe`: `null` para quien no puede ver cuentas corrientes (no viaja a la pantalla). */
export type ACuentaAlSalir = Readonly<{ importe: string | null }>;

/**
 * Las habitaciones con algo facturado a cuenta todavía pendiente, para decirlo al registrar la salida: la SUMA de sus facturas. Sale de la lectura del folio (que ya recorta por permisos). Es solo
 * información: sin permiso de ver la cuenta o si la lectura falla, no sale y la salida se registra igual.
 */
export async function verLoACuentaAlSalir(
  d: DependenciasDelFolioWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  estadiaIds: readonly string[],
): Promise<Readonly<Record<string, ACuentaAlSalir>>> {
  const pendientes: Record<string, ACuentaAlSalir> = {};
  // De a una: cada lectura abre su transacción.
  for (const estadiaId of estadiaIds) {
    try {
      const folio = await verElFolioDeLaEstadia(d, contexto, sucursalId, estadiaId);
      if (!folio.ok) continue;
      const aCuenta = folio.dato.lineas.flatMap((l) => (l.tipo === "A_CUENTA" ? [l.importe] : []));
      if (aCuenta.length > 0) {
        pendientes[estadiaId] = { importe: sumaDeImportes(aCuenta) };
      } else if (folio.dato.lineas.some((l) => l.tipo === "RESTO_A_CUENTA")) {
        pendientes[estadiaId] = { importe: null };
      }
    } catch (excepcion) {
      // Queda registrado; la ficha sale sin la línea.
      aRespuestaDeExcepcion(excepcion, d.respuesta);
    }
  }
  return pendientes;
}
