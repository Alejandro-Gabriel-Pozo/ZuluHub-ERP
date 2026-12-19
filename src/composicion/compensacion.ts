import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import { crearCasosDeCompensacion } from "../modulos/cuenta_corriente/publico";
import type { Transacciones } from "../puertos/transacciones";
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
