import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import {
  crearCasosDeCompensacion,
  crearConsultasDeCompensacion,
} from "../modulos/cuenta_corriente/publico";
import type { Transacciones } from "../puertos/transacciones";
import { crearApoyoDeLaCompensacion } from "./apoyo-de-compensacion";
import type { TxDeApp } from "./conexiones";

/**
 * La compensación entre las dos cuentas de una parte (C; DEC-CCL-023), armada sobre la transacción de la app: la cuenta corriente, el libro de saldos (los dos sentidos) y las compensaciones sobre la MISMA conexión,
 * así los dos asientos, sus imputaciones y la fila que los une van juntos o no va nada. La pantalla la usará en el tramo siguiente (D).
 */
export function crearCompensacion(
  d: Readonly<{ transacciones: Transacciones<TxDeApp>; reglas: ReglasDeEmpresa }>,
) {
  return crearCasosDeCompensacion<TxDeApp>({ transacciones: d.transacciones, reglas: d.reglas });
}

/** La hoja de «Compensar cuentas» (D): solo lectura, con el número de cada factura que ponen fiscal, compras y ventas (`apoyo-de-compensacion.ts`). */
export function crearConsultasDeLaCompensacion(
  d: Readonly<{ transacciones: Transacciones<TxDeApp>; reglas: ReglasDeEmpresa }>,
) {
  return crearConsultasDeCompensacion({
    transacciones: d.transacciones,
    reglas: d.reglas,
    apoyo: crearApoyoDeLaCompensacion(),
  });
}
