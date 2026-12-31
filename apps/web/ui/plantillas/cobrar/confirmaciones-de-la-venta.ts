import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  CODIGO_DE_EXISTENCIA_NEGATIVA,
  CONFIRMACION_EXISTENCIA_NEGATIVA,
  CONFIRMACION_VENTA_A_CERO,
} from "../venta/modelo-de-la-cuenta";

/** `true` si el servidor avisó «Va a quedar en negativo. ¿Confirmás?» (control de existencia negativa en `AVISAR`): la venta no escribió nada y espera «Confirmar» o «Cancelar» (DEC-STK-011). */
export const pideConfirmarElNegativo = (rechazo: ErrorPublico | null): boolean =>
  rechazo?.codigo === CODIGO_DE_EXISTENCIA_NEGATIVA;

/** Lo que el pedido de venta confirma (`CONFIRMACIONES_DE_VENTA` del servidor): vender a $ 0 y dejar existencias en negativo; ninguna, sin la clave. */
export function confirmacionesDeLaVenta(
  confirmoCero: boolean,
  confirmaElNegativo: boolean,
): readonly string[] | undefined {
  const confirmaciones = [
    ...(confirmoCero ? [CONFIRMACION_VENTA_A_CERO] : []),
    ...(confirmaElNegativo ? [CONFIRMACION_EXISTENCIA_NEGATIVA] : []),
  ];
  return confirmaciones.length === 0 ? undefined : confirmaciones;
}
