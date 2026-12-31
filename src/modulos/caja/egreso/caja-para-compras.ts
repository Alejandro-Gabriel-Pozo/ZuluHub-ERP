import type { CajaParaCompras } from "./contrato";
import { anularEgresoEnTx, registrarEgresoEnTx } from "./egreso-por-origen";
import { anularIngresoEnTx, registrarIngresoEnTx } from "./ingreso-por-origen";

/** La clave con la que un origen sacó plata: la composición la usa para saber de qué sucursal salió un pago (A-116). */
export { claveDeEgreso } from "./egreso-por-origen";

/**
 * El puerto de caja que implementa la composición para compras (E9 T10b): un objeto de funciones sin estado, cada una en la transacción de quien llama.
 * No pasa por el guard de caja (autoriza compras con la acción que paga) y no es una acción de servidor ni una ruta. GS-MARCA suma dos LECTURAS de las salidas con rubro (la empresa sale del contexto, nunca del pedido).
 */
export const cajaParaCompras: CajaParaCompras = {
  registrarEgresoEnTx,
  anularEgresoEnTx,
  registrarIngresoEnTx,
  anularIngresoEnTx,
  salidasConRubroParaMarcar: (tx, contexto, filtro) =>
    tx.movimientosDeDinero.salidasConRubroParaMarcar(contexto.empresaId, filtro),
  salidaConRubro: (tx, contexto, entrada) =>
    tx.movimientosDeDinero.salidaConRubro(contexto.empresaId, entrada.salidaId),
  salidasDeGastoDelPeriodo: (tx, contexto, filtro) =>
    tx.movimientosDeDinero.salidasDeGastoDelPeriodo(contexto.empresaId, filtro),
};
