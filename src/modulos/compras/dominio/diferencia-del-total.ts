import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ComprobanteCalculado } from "./comprobante";
import { TOLERANCIA_DEL_TOTAL_EN_CENTAVOS } from "./comprobante";
import { leerMotivoDeCondicion } from "./condicion-del-periodo";
import { leerImporte, textoDeImporte } from "./decimal";

/**
 * El tope de la diferencia entre el total que dice el papel y el que calcula el sistema (COM-02, decisión del dueño del 05/12/2026): hasta $ 1 por cada alícuota distinta del comprobante (mínimo $ 1) pasa solo, con el aviso de
 * siempre (redondeo); más que eso se avisa y, confirmado (con motivo opcional), queda registrado quién lo cargó y cuándo (`registrado_por` y `registrado_en` de la misma fila). Una sola regla para todos los caminos de carga (compra, factura, gasto, nota de crédito y de
 * débito); se calcula en el SERVIDOR con las alícuotas que `calcularComprobante` sacó de las líneas ya validadas, nunca con un tope, una cantidad de alícuotas o un estado que mande la pantalla. Todo en centavos enteros. Puro: sin reloj ni azar.
 *
 * SUPUESTO (DEC-COM-122): `EXENTO` y `NO_GRAVADO` cuentan como una alícuota más si aparecen (así las trae `importesPorAlicuota`); un comprobante B o C, que no discrimina, es una sola.
 */
export const TOPE_POR_ALICUOTA_EN_CENTAVOS = 100n;

export type EstadoDeLaDiferencia = "IGUAL" | "REDONDEO" | "FUERA_DEL_TOPE";

export type DiferenciaDelTotal = Readonly<{
  estado: EstadoDeLaDiferencia;
  /** El valor absoluto de la diferencia, en pesos (texto decimal exacto). */
  diferencia: string;
  /** El tope que rige para este comprobante, en pesos (texto decimal exacto). */
  tope: string;
}>;

/**
 * `IGUAL`: la diferencia no pasa de la tolerancia de ARCA (1 centavo), sin aviso. `REDONDEO`: pasa de ahí pero no del tope: se carga con el aviso y sin motivo. `FUERA_DEL_TOPE`: pasa del tope: se avisa. Un total que no se puede leer es un
 * dato roto (el cálculo ya lo validó): falla en voz alta, no se inventa un estado.
 */
export function evaluarDiferenciaDelTotal(
  calculado: Pick<
    ComprobanteCalculado,
    "totalCalculado" | "totalSegunFactura" | "importesPorAlicuota"
  >,
): DiferenciaDelTotal {
  const propio = leerImporte(calculado.totalCalculado);
  const papel = leerImporte(calculado.totalSegunFactura);
  if (propio === null || papel === null) {
    throw new Error("el comprobante calculado trae un total que no es un importe");
  }
  // Stryker disable next-line EqualityOperator: con diferencia cero el orden de la resta no cambia el resultado
  const diferencia = papel > propio ? papel - propio : propio - papel;
  const alicuotas = BigInt(
    Math.max(1, new Set(calculado.importesPorAlicuota.map((i) => i.alicuota)).size),
  );
  const tope = TOPE_POR_ALICUOTA_EN_CENTAVOS * alicuotas;
  const estado =
    diferencia <= TOLERANCIA_DEL_TOTAL_EN_CENTAVOS
      ? "IGUAL"
      : diferencia <= tope
        ? "REDONDEO"
        : "FUERA_DEL_TOPE";
  return { estado, diferencia: textoDeImporte(diferencia), tope: textoDeImporte(tope) };
}

/** El motivo de la diferencia se lee igual que los demás motivos del módulo (una línea, de 1 a 500 caracteres, con una letra): una sola implementación. */
export const leerMotivoDeLaDiferencia = leerMotivoDeCondicion;

export type DiferenciaSinConfirmar = Readonly<{
  error: "DIFERENCIA_DEL_TOTAL_SIN_CONFIRMAR";
  /** El importe de la diferencia, en pesos: se muestra y es lo que se confirma. */
  importe: string;
}>;

export type ErrorDeLaDiferencia = DiferenciaSinConfirmar | "MOTIVO_DE_DIFERENCIA_NO_CORRESPONDE";

/**
 * Lo que decide el tope con el estado, el motivo y lo confirmado (dueño, 29/12, DEC-COM-287: «Muestra la diferencia. El motivo es opcional.»). Fuera del tope pasa con un motivo, o sin él si la persona confirmó ESE importe; si no, avisa. Dentro
 * (igual o redondeo), un motivo que viene se rechaza (sin motivos de adorno). Devuelve el motivo a guardar (`null` si no hay).
 */
export function resolverLaDiferencia(
  diferencia: DiferenciaDelTotal,
  motivo: string | null,
  confirmada?: string,
): Resultado<string | null, ErrorDeLaDiferencia> {
  if (diferencia.estado === "FUERA_DEL_TOPE") {
    return motivo !== null || confirmada === diferencia.diferencia
      ? ok(motivo)
      : err({ error: "DIFERENCIA_DEL_TOTAL_SIN_CONFIRMAR", importe: diferencia.diferencia });
  }
  return motivo === null ? ok(null) : err("MOTIVO_DE_DIFERENCIA_NO_CORRESPONDE");
}
