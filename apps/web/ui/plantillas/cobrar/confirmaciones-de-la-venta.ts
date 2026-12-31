import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  CODIGO_DE_EXISTENCIA_NEGATIVA,
  CONFIRMACION_EXISTENCIA_NEGATIVA,
  CONFIRMACION_VENTA_A_CERO,
} from "../venta/modelo-de-la-cuenta";

const CONFIRMACION_LIMITE_DE_CREDITO = "LIMITE_DE_CREDITO";

/** `true` si el servidor avisó «Va a quedar en negativo. ¿Confirmás?» (control de existencia negativa en `AVISAR`): la venta no escribió nada y espera «Confirmar» o «Cancelar» (DEC-STK-011). */
export const pideConfirmarElNegativo = (rechazo: ErrorPublico | null): boolean =>
  rechazo?.codigo === CODIGO_DE_EXISTENCIA_NEGATIVA;

/** Lo que el pedido de venta confirma (`CONFIRMACIONES_DE_VENTA` del servidor): vender a $ 0, dejar existencias en negativo y pasar el límite de crédito; ninguna, sin la clave. */
export function confirmacionesDeLaVenta(
  confirmoCero: boolean,
  confirmaElNegativo: boolean,
  confirmaElLimite = false,
): readonly string[] | undefined {
  const confirmaciones = [
    ...(confirmoCero ? [CONFIRMACION_VENTA_A_CERO] : []),
    ...(confirmaElNegativo ? [CONFIRMACION_EXISTENCIA_NEGATIVA] : []),
    ...(confirmaElLimite ? [CONFIRMACION_LIMITE_DE_CREDITO] : []),
  ];
  return confirmaciones.length === 0 ? undefined : confirmaciones;
}
