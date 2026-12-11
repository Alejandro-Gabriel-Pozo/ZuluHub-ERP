import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../../src/capacidades/vocabulario/vocabulario";
import { formatearFecha } from "../../../patrones/formato-fiscal";

/**
 * El bloque de servicio de la hoja (versión 5 del modelo de impresión): el período facturado y la fecha de vencimiento del pago, con los
 * rótulos aprobados del catálogo. Las fechas son civiles (`YYYY-MM-DD`) y solo se reordenan como texto (`formatearFecha`): no pasan por
 * `Date` ni por una zona horaria. Aparte de `modelo-de-la-hoja.ts`, que está en el tope de 400 líneas (por eso el tipo es estructural:
 * importarlo haría un ciclo). Sin servicio no hay filas: la hoja de un comprobante de productos sale como siempre.
 * Previene: imprimir una fecha corrida por la zona horaria o un rótulo que no aprobó el dueño. Chequeo: `filas-de-servicio.test.ts`.
 */
export type ServicioParaLaHoja = Readonly<{
  desde: string;
  hasta: string;
  vencimientoDePago: string;
}>;

export const filasDeServicio = (
  d: DiccionarioResuelto,
  servicio: ServicioParaLaHoja | undefined,
): readonly Readonly<{ rotulo: string; valor: string }>[] =>
  servicio === undefined
    ? []
    : [
        {
          rotulo: texto(d, "fiscal.pantalla.imprimir_periodo_desde"),
          valor: formatearFecha(servicio.desde),
        },
        {
          rotulo: texto(d, "fiscal.pantalla.listado_rotulo_hasta"),
          valor: formatearFecha(servicio.hasta),
        },
        {
          rotulo: texto(d, "fiscal.pantalla.imprimir_vencimiento_del_pago"),
          valor: formatearFecha(servicio.vencimientoDePago),
        },
      ];
