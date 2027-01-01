import "server-only";
import { revalidatePath } from "next/cache";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  registrarLaSalida,
  verLoACuentaAlSalir,
  verLosSaldosAlSalir,
  type ACuentaAlSalir,
  type SaldoAlSalir,
} from "../../../src/composicion/salida-de-la-reserva-web";
import { RUTA_DE_RESERVA } from "../ui/plantillas/reservas/rutas-de-reservas";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { dependencias, enLaSucursal, sucursalDeTrabajo } from "./reservas";
import { POR_UNA_ESTADIA } from "./reserva-de-reservas";

/** El servidor de «Registrar salida» de la pantalla «Reserva»: la salida y el aviso del saldo sin cobrar. */

/** Los rechazos por saldo: la ficha se vuelve a pedir para que la ventana, que sigue abierta, muestre el importe de ahora. */
const POR_EL_SALDO: ReadonlySet<string> = new Set([
  "RESERVAS_SALIDA_SALDO_CAMBIO",
  "RESERVAS_SALIDA_CON_SALDO",
]);

export async function registrarLaSalidaDeLaEstadia(
  estadiaId: string,
  saldoVisto: string,
): Promise<ResultadoDeAccion> {
  const resultado = await enLaSucursal(
    (contexto, sucursalId) =>
      registrarLaSalida(dependencias, contexto, sucursalId, {
        estadiaId,
        ...(saldoVisto === "" ? {} : { saldoVisto }),
      }),
    POR_UNA_ESTADIA,
  );
  if (resultado.error !== null && POR_EL_SALDO.has(resultado.error.codigo)) {
    revalidatePath(RUTA_DE_RESERVA);
  }
  return resultado;
}

/** El saldo sin cobrar de las habitaciones en la casa (para avisarlo antes de registrar la salida). */
export function cargarLosSaldosAlSalir(
  contexto: ContextoOperativo,
  estadiaIds: readonly string[],
): Promise<Readonly<Record<string, SaldoAlSalir>>> {
  return verLosSaldosAlSalir(dependencias, contexto, estadiaIds);
}

/** Lo pendiente a cuenta de las habitaciones en la casa (se dice al registrar la salida). Sin sucursal de trabajo, nada. */
export async function cargarLoACuentaAlSalir(
  contexto: ContextoOperativo,
  estadiaIds: readonly string[],
): Promise<Readonly<Record<string, ACuentaAlSalir>>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  if (!sucursal.ok) return {};
  return verLoACuentaAlSalir(
    { respuesta: dependencias.respuesta, folioDeLaEstadia: web.folioDeLaEstadia },
    contexto,
    sucursal.dato,
    estadiaIds,
  );
}
