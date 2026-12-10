import {
  calcularDiferenciaObservada,
  ordenarPorValorDelFaltante,
  type ComparacionConElAnterior,
  type PeriodoObservado,
  type RecetaReal,
} from "../dominio/diferencia-observada";
import type { FilaLeidaDeDiferencia } from "../persistencia/lecturas-de-diferencia-observada";

export type {
  ComparacionConElAnterior,
  PeriodoObservado,
  RecetaReal,
  SentidoDeTendencia,
} from "../dominio/diferencia-observada";

/**
 * Las cuentas de la consulta «diferencia observada» (PR-STK-OBS, DEC-STK-022): una consulta no importa el dominio (ADR-005), así que el cálculo
 * por fila y el ranking por valor del faltante se arman acá, con la regla única del dominio. Puro: no lee ni escribe.
 */
export type MotivoSinDatoSuficiente = "FALTAN_CONTEOS";

export type FilaDeDiferenciaObservada = Readonly<{
  sucursalId: string;
  depositoId: string;
  articuloId: string;
  nombre: string;
  /** La unidad de stock del artículo: todas las cantidades de la fila van en ella. */
  unidadId: string;
  estado: "CON_DATO" | "SIN_DATO_SUFICIENTE";
  motivo: MotivoSinDatoSuficiente | null;
  periodos: readonly PeriodoObservado[];
  /** La comparación del último período con el anterior; `null` hasta 2 períodos. */
  tendencia: ComparacionConElAnterior | null;
  factorObservado: string | null;
  recetaReal: RecetaReal | null;
  /** Lugar en el ranking por valor del faltante del último período (desde 1); `null` si no falta, no tiene valor o no tiene períodos. */
  posicionEnRanking: number | null;
}>;

/** Calcula cada fila leída (un artículo en un depósito) y las devuelve en el orden del ranking: primero los faltantes de mayor valor. */
export function filasDeDiferenciaObservada(
  sucursalId: string,
  leidas: readonly FilaLeidaDeDiferencia[],
): FilaDeDiferenciaObservada[] {
  const calculadas = leidas.map((f) => ({
    leida: f,
    calculo: calcularDiferenciaObservada(f.periodos),
  }));
  const { orden, posiciones } = ordenarPorValorDelFaltante(
    calculadas.map(({ leida, calculo }) => {
      const ultimo = calculo.periodos[calculo.periodos.length - 1];
      return {
        nombreClave: leida.nombreClave,
        articuloId: leida.articuloId,
        depositoId: leida.depositoId,
        ultimo: ultimo === undefined ? null : { faltante: ultimo.faltante, valor: ultimo.valor },
      };
    }),
  );
  return orden.flatMap((indice): FilaDeDiferenciaObservada[] => {
    const fila = calculadas[indice];
    if (fila === undefined) return [];
    const { leida, calculo } = fila;
    const conDato = calculo.periodos.length > 0;
    return [
      {
        sucursalId,
        depositoId: leida.depositoId,
        articuloId: leida.articuloId,
        nombre: leida.nombre,
        unidadId: leida.unidadId,
        estado: conDato ? "CON_DATO" : "SIN_DATO_SUFICIENTE",
        motivo: conDato ? null : "FALTAN_CONTEOS",
        periodos: calculo.periodos,
        tendencia: calculo.tendencia,
        factorObservado: calculo.factorObservado,
        recetaReal: calculo.recetaReal,
        posicionEnRanking: posiciones.get(indice) ?? null,
      },
    ];
  });
}
