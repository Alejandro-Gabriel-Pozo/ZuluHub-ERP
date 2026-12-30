import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import { crearCasosDeSaldoInicial } from "../modulos/cuenta_corriente/publico";
import type { Transacciones } from "../puertos/transacciones";
import type { TxDeApp } from "./conexiones";

/** El saldo inicial de un cliente (0277), sobre la transacción de la app: la ficha, el libro de saldos y la marca en la misma conexión, así van juntos o no va nada. */
export function crearSaldoInicial(
  d: Readonly<{ transacciones: Transacciones<TxDeApp>; reglas: ReglasDeEmpresa }>,
) {
  return crearCasosDeSaldoInicial<TxDeApp>({ transacciones: d.transacciones, reglas: d.reglas });
}
