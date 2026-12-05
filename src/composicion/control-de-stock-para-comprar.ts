import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import type { ControlDeStockParaComprar } from "../modulos/compras/publico";
import { crearPuertosDeStock } from "../modulos/stock/publico";
import type { TxDeApp } from "./conexiones";

/**
 * Qué productos de una compra entran al stock, para la cotización de «Nueva compra» (E1-01): la misma pregunta que hace «Comprar y recibir» al guardar (`articulosDeVenta.controla`: artículo controlado y
 * activo, con el módulo de stock operando), así «Entra a tu stock» solo se dice cuando de verdad entra. La composición es el único lugar donde se tocan compras y stock. Lee, no escribe.
 *
 * La transacción que recibe es la de las consultas de compras; en la composición es SIEMPRE la `TxDeApp` (que contiene los repositorios de stock). Si alguien arma el puerto con otra sin ellos, falla
 * cerrado en vez de contestar «entra» sin saberlo.
 */
function comoTxDeApp(tx: object): TxDeApp {
  if (
    !("articulosDeStock" in tx) ||
    !("composicionesDeStock" in tx) ||
    !("productosParaStock" in tx) ||
    !("autorizacion" in tx)
  ) {
    throw new Error("saber qué entra al stock necesita la transacción compuesta con stock");
  }
  return tx as TxDeApp;
}

export function crearControlDeStockParaComprar(reglas: ReglasDeEmpresa): ControlDeStockParaComprar {
  const puertos = crearPuertosDeStock({ reglas });
  return {
    async controla(tx, contexto, productoIds) {
      const control = await puertos.articulosDeVenta.controla(
        comoTxDeApp(tx),
        contexto,
        productoIds,
      );
      return new Set(productoIds.filter((id) => control.get(id)?.controla === true));
    },
  };
}
