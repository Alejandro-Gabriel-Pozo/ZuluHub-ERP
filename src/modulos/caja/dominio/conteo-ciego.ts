import type { ClaveDeInterruptor } from "../../../capacidades/planes/interruptores-del-negocio";
import { importeATexto } from "../../../primitivas/dinero/importe";
import type { ArqueoCalculado } from "./arqueo";

/**
 * El conteo ciego (DEC-AUD-015, DEC-AUD-017): con el interruptor de la empresa encendido, nadie ve lo esperado antes de declarar lo contado. Sin fila, apagado: todo queda como siempre.
 */
export const INTERRUPTOR_DE_CONTEO_CIEGO = "conteo_ciego" satisfies ClaveDeInterruptor;

/** La constancia de cada conteo confirmado. Solo inserción: la primera de la sesión es «el primer conteo» (orden por `id`, con la sesión bloqueada). */
export const ACCION_DE_CONTEO_DECLARADO = "SESION_CAJA_CONTEO_DECLARADO";

/**
 * Lo contado, en forma comparable: `[líneas, monedas, billetes]`, con las líneas en el orden del arqueo y solo los billetes con cantidad. Son solo listas, no objetos, porque `jsonb` reordena las claves
 * de un objeto y lo guardado dejaría de coincidir con lo mismo recién contado.
 */
export function conteoComparable(
  arqueo: ArqueoCalculado,
): readonly [
  readonly (readonly [string, string | null, string | null])[],
  string | null,
  readonly (readonly [number, number])[],
] {
  const monedas = arqueo.lineas.find((l) => l.contadoMonedas !== null)?.contadoMonedas ?? null;
  return [
    arqueo.lineas.map(
      (l) =>
        [
          l.medioDePagoId,
          l.cuentaDeCobroId,
          l.contado === null ? null : importeATexto(l.contado),
        ] as const,
    ),
    monedas === null ? null : importeATexto(monedas),
    arqueo.billetes.filter((b) => b.cantidad > 0).map((b) => [b.denominacion, b.cantidad] as const),
  ];
}
