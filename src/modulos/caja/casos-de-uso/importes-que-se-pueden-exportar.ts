import type { ContextoOperativo } from "../../../contexto/contexto";
import type {
  ConciliacionDeLaJornada,
  LineaDeConciliacionVista,
} from "../consultas/conciliacion-de-la-jornada";
import type { JornadaElegida } from "../consultas/jornada-comun";
import { visibilidadDelEsperado } from "../persistencia/lectura-del-conteo-ciego";
import type { TxDeCaja } from "./contrato";

/**
 * Qué importes de la conciliación pueden salir en un archivo. El Cierre del día solo muestra la conciliación con el día en cierre o cerrado;
 * la descarga anda también con el día abierto, así que acá se decide con las cajas de la jornada:
 * - con una caja sin cerrar no hay conteo del día: «Declarado» y «Diferencia» salen vacíos y «Sin declarar» (si no, parece un faltante);
 * - con conteo ciego y alguna caja que no confirmó su conteo (la misma regla del cierre, `visibilidadDelEsperado`; DEC-AUD-017), tampoco sale
 *   nada con lo que se calcule lo esperado.
 */
export type LineaExportada = Omit<LineaDeConciliacionVista, "registrado" | "cobrado" | "devuelto"> &
  Readonly<{
    registrado: LineaDeConciliacionVista["registrado"] | null;
    cobrado: LineaDeConciliacionVista["cobrado"] | null;
    devuelto: LineaDeConciliacionVista["devuelto"] | null;
  }>;

export type ConciliacionExportada = Omit<ConciliacionDeLaJornada, "lineas"> &
  Readonly<{ lineas: readonly LineaExportada[] }>;

export async function conciliacionQueSePuedeExportar(
  tx: TxDeCaja,
  contexto: ContextoOperativo,
  { sucursal, fecha }: JornadaElegida,
  conciliacion: ConciliacionDeLaJornada,
): Promise<Readonly<{ conciliacion: ConciliacionExportada; verEsperado: boolean }>> {
  const sesiones = await tx.sesiones.deLaJornada(contexto.empresaId, sucursal, fecha);
  let verEsperado = true;
  for (const sesion of sesiones) {
    const visible = await visibilidadDelEsperado(tx, contexto.empresaId, sesion);
    verEsperado &&= visible.verEsperado;
  }
  const sinContar = sesiones.some((s) => s.estado !== "CERRADA");
  return {
    verEsperado,
    conciliacion: {
      ...conciliacion,
      lineas: conciliacion.lineas.map((l): LineaExportada => ({
        ...l,
        ...(sinContar
          ? { declarado: null, diferencia: null, estadoDeConteo: "SIN_DATO" as const }
          : {}),
        ...(verEsperado ? {} : { registrado: null, cobrado: null, devuelto: null }),
      })),
    },
  };
}
