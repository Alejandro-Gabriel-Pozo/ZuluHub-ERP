import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import { crearCasosDeCobranzaACuenta } from "../modulos/cuenta_corriente/publico";
import type { Transacciones } from "../puertos/transacciones";
import { crearCajaParaCuentaCorriente } from "./caja-para-cuenta-corriente";
import type { TxDeApp } from "./conexiones";

/**
 * La cobranza a cuenta del cliente y su saldo a favor (T1b), armados sobre la transacción de la app: la cuenta corriente, el libro y Caja sobre la MISMA conexión, así el ingreso de dinero
 * y los asientos van juntos o no va nada. Solo servidor hasta que la pantalla esté aprobada (`arquitectura/pantallas/funciones.json`).
 */
export function crearCobranzaACuenta(
  d: Readonly<{ transacciones: Transacciones<TxDeApp>; reglas: ReglasDeEmpresa }>,
) {
  return crearCasosDeCobranzaACuenta<TxDeApp>({
    transacciones: d.transacciones,
    reglas: d.reglas,
    caja: crearCajaParaCuentaCorriente<TxDeApp>(),
  });
}
