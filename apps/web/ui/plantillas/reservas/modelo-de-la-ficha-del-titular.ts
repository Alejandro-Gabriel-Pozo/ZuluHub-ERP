import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import type { FichaDelTitular } from "./vista-de-la-reserva";

/** Proponer la ficha que ya tiene el documento del titular: solo pudiendo editar la estadía y si a alguna habitación le falta cliente. Desactivada, se dice quién la activa (DEC-PAN-138). */
export function fichaDelTitular(
  datos: Readonly<{ habitaciones: readonly Readonly<{ conCliente: boolean }>[] }>,
  puedeVincular: boolean,
  ficha: Readonly<{ id: string; nombre: string; activo: boolean }> | null,
  d: DiccionarioResuelto,
): FichaDelTitular | null {
  if (ficha === null || !puedeVincular) return null;
  if (datos.habitaciones.every((e) => e.conCliente)) return null;
  if (!ficha.activo) {
    return { tipo: "DESACTIVADA", texto: texto(d, "reservas.reserva.ficha_desactivada") };
  }
  return {
    tipo: "VINCULAR",
    parteId: ficha.id,
    vincular: texto(d, "reservas.reserva.vincular_cliente"),
    pregunta: texto(d, "reservas.reserva.vincular_pregunta", { nombre: ficha.nombre }),
    volver: texto(d, "ventas.ticket.volver"),
    cerrar: texto(d, "salon.texto.escritorio_cerrar"),
  };
}
