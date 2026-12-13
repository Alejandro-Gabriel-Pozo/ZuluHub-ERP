import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  cancelarLaHabitacion,
  marcarQueNoSePresento,
  registrarLaEntrada,
  registrarLaSalida,
  verLaReserva,
  type ReservaParaLaPantalla,
} from "../../../src/composicion/reserva-web";
import { vincularLaReservaConElCliente } from "../../../src/composicion/reserva-cliente-web";
import { RUTA_DE_CALENDARIO, RUTA_DE_RESERVA } from "../ui/plantillas/reservas/rutas-de-reservas";
import type { ResultadoDeAccion } from "./acciones";
import { dependencias, enLaSucursal, sucursalDeTrabajo } from "./reservas";
import { textoDe } from "./formularios-de-caja";

/**
 * El servidor de la pantalla «Reserva» de Reservas (maqueta v1 del dueño; DEC-RES-046). La empresa y la persona las pone `conLaEmpresa`; la sucursal, `sucursalDelPedido` (la efectiva del
 * dispositivo, `""` si ninguna: la composición cierra con el genérico, nunca «todas»). De la dirección solo viene el id de la reserva y se valida en la lectura. La estadía de cada acción la liga la
 * página con `.bind` (Next la cifra: no viaja en un campo); del formulario de «Cancelar» solo se lee el motivo. Con éxito, la reserva y el Calendario se vuelven a pedir (`revalidatePath`) y la
 * pantalla se refresca sola. Repetir una acción es inocuo: el caso de uso devuelve lo ya hecho. Chequeo: `test/integracion/reserva-web.test.ts` (con la base real).
 */

/** La reserva de la dirección, en la sucursal de trabajo, con todas sus habitaciones. Un id que no es de esa sucursal o no existe sale como el genérico. */
export async function cargarLaReserva(
  contexto: ContextoOperativo,
  reservaId: string,
): Promise<Respuesta<ReservaParaLaPantalla>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  return sucursal.ok ? verLaReserva(dependencias, contexto, sucursal.dato, reservaId) : sucursal;
}

/** Las pantallas que muestran el estado de una estadía: la reserva y el Calendario. */
const POR_UNA_ESTADIA = [RUTA_DE_RESERVA, RUTA_DE_CALENDARIO] as const;

export function registrarLaEntradaDeLaEstadia(estadiaId: string): Promise<ResultadoDeAccion> {
  return enLaSucursal(
    (contexto, sucursalId) => registrarLaEntrada(dependencias, contexto, sucursalId, { estadiaId }),
    POR_UNA_ESTADIA,
  );
}

export function registrarLaSalidaDeLaEstadia(estadiaId: string): Promise<ResultadoDeAccion> {
  return enLaSucursal(
    (contexto, sucursalId) => registrarLaSalida(dependencias, contexto, sucursalId, { estadiaId }),
    POR_UNA_ESTADIA,
  );
}

export function marcarElNoShowDeLaEstadia(estadiaId: string): Promise<ResultadoDeAccion> {
  return enLaSucursal(
    (contexto, sucursalId) =>
      marcarQueNoSePresento(dependencias, contexto, sucursalId, { estadiaId }),
    POR_UNA_ESTADIA,
  );
}

export function cancelarLaEstadia(estadiaId: string, datos: FormData): Promise<ResultadoDeAccion> {
  return enLaSucursal(
    (contexto, sucursalId) =>
      cancelarLaHabitacion(dependencias, contexto, sucursalId, {
        estadiaId,
        motivo: textoDe(datos, "motivo"),
      }),
    POR_UNA_ESTADIA,
  );
}

/**
 * Vincula con el cliente (el que se acaba de crear en Clientes) todas las habitaciones de la reserva que aún no tienen uno (DEC-RES-048). Nada viene del navegador más que los dos ids: la
 * composición los valida como identificadores y el caso de uso decide el permiso, la empresa y la sucursal. Repetirla es inocuo (`yaEstaba`). Con éxito, la reserva y el Calendario se vuelven a pedir.
 */
export function vincularLaReservaConElClienteDeReservas(
  reservaId: string,
  parteId: string,
): Promise<ResultadoDeAccion> {
  return enLaSucursal(
    (contexto, sucursalId) =>
      vincularLaReservaConElCliente(dependencias, contexto, sucursalId, { reservaId, parteId }),
    POR_UNA_ESTADIA,
  );
}
