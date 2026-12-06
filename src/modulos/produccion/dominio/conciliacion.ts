import { TEXTOS_DE_PRODUCCION } from "../../../capacidades/vocabulario/catalogo-produccion";

/**
 * La conciliación de una tanda al reponer (PRO-1, DEC-PRO-100 a 106): al abrir una orden de un producto con saldo teórico se pregunta cuánto quedó. Puro, sobre cantidades exactas en unidades mínimas de la unidad de stock.
 * Convención de signo, que no se cambia: DIFERENCIA = TEÓRICO − CONTADO; positivo = falta mercadería (se saca del stock), negativo = excedente físico (se agrega: «Más de lo esperado»). «No sé» no inventa un número:
 * sin diferencia (vacía, nunca 0) y sin movimiento, y la conciliación queda pendiente. Una regla, un lugar: la usan el caso de uso y la prueba.
 */
export type Conciliacion = Readonly<{
  respuesta: "CONTADO" | "NO_SE";
  contado: bigint | null;
  /** Teórico − contado; `null` con «No sé». */
  diferencia: bigint | null;
  /** `BAJA`: sale la diferencia; `ALTA`: entra el excedente (si hay dónde); `NINGUNO`: contado igual al teórico, o «No sé». */
  movimiento: "NINGUNO" | "BAJA" | "ALTA";
}>;

/** `contado` es `null` para «No sé». Un teórico que no es mayor que cero no se concilia (no se pregunta) y un contado negativo no existe: son defectos de quien llama, no errores de la persona. */
export function conciliar(teorico: bigint, contado: bigint | null): Conciliacion {
  if (teorico <= 0n)
    throw new RangeError("conciliación: el saldo teórico tiene que ser mayor que cero");
  if (contado === null) {
    return { respuesta: "NO_SE", contado: null, diferencia: null, movimiento: "NINGUNO" };
  }
  if (contado < 0n) throw new RangeError("conciliación: lo contado no puede ser negativo");
  const diferencia = teorico - contado;
  return {
    respuesta: "CONTADO",
    contado,
    diferencia,
    movimiento: diferencia > 0n ? "BAJA" : diferencia < 0n ? "ALTA" : "NINGUNO",
  };
}

/** El rótulo que queda en el movimiento de stock (su detalle): «Diferencia de la tanda» si falta, «Más de lo esperado» si sobra. Salen del catálogo de textos aprobados (5 y 6). */
export const detalleDelAjusteDeConciliacion = (movimiento: "BAJA" | "ALTA"): string =>
  TEXTOS_DE_PRODUCCION[
    movimiento === "BAJA"
      ? "produccion.conciliar.diferencia_de_la_tanda"
      : "produccion.conciliar.inconsistencia"
  ].porDefecto;

/** La clave de idempotencia del ajuste: sale del id de la orden (una orden, un ajuste), con otro prefijo que el consumo y el producto (que usan el id a secas). */
export const claveDelAjusteDeConciliacion = (ordenId: string): string => `conc-${ordenId}`;
