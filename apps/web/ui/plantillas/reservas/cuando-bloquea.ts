import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { civil } from "./fechas-del-calendario";

/**
 * Cuándo bloquea un bloqueo con hora o sin fin, como lo lee la persona: «31/12/2026 10:00 – 31/12/2026 16:00», o «31/12/2026 · Sin fecha de fin» (con la hora solo si la tiene); `null` en uno por
 * noches. Un solo lugar para el Calendario y las demás pantallas de bloqueos. Lo levantado tiene que llegar sin horas ni «sin fin».
 */
export function cuandoBloquea(
  b: Readonly<{
    desde: string;
    hasta: string;
    horaDesde: string | null;
    horaHasta: string | null;
    sinFin: boolean;
  }>,
  d: DiccionarioResuelto,
): string | null {
  const momento = (fecha: string, hora: string | null): string =>
    hora === null ? fechaParaMostrar(civil(fecha)) : `${fechaParaMostrar(civil(fecha))} ${hora}`;
  if (b.sinFin) {
    return `${momento(b.desde, b.horaDesde)} · ${texto(d, "reservas.calendario.sin_fin")}`;
  }
  return b.horaHasta === null
    ? null
    : `${momento(b.desde, b.horaDesde)} – ${momento(b.hasta, b.horaHasta)}`;
}
