import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import { err } from "../primitivas/resultado/resultado";
import {
  crearPuertosDeStock,
  traducirMovimiento,
  type ErrorDeStock,
} from "../modulos/stock/publico";
import type { LecturaDeStockNoDescontado } from "../modulos/ventas/publico";
import type {
  ErrorDelStock,
  ExistenciaNegativaSinConfirmar,
  StockDeVentas,
} from "../modulos/ventas/publico";
import type { TxDeApp } from "./conexiones";

/**
 * El adaptador que une ventas y stock (E5-T12; E4 §3.10): la composición es el ÚNICO lugar donde se tocan los dos módulos (regla `ventas-sin-stock`).
 * Traduce el puerto de ventas (`StockDeVentas`, tipos propios) a los puertos que stock ofrece (`ConsumoDeStock`, `ReversionDeStock`, `DepositoDeVenta`,
 * `ArticulosDeVenta`) y los llama con la MISMA `tx`: la `TxDeApp` ya compone los repositorios de ventas y de stock sobre la misma conexión, así el
 * ticket, la salida de stock y su auditoría son todo o nada. Los puertos de stock no autorizan (la acción la puso ventas y queda en el libro) pero
 * sí miran que el módulo opere para la empresa: apagado, `controla` da `false` y la salida devuelve el motivo.
 */

/**
 * La transacción que recibe el puerto es la de ventas; en la composición es SIEMPRE la `TxDeApp` (`tipos-tx.test.ts`: contiene la de ventas y la de
 * stock). Si alguien arma el puerto con otra transacción sin los repositorios de stock, falla cerrado en vez de descontar a medias.
 */
function comoTxDeApp(tx: object): TxDeApp {
  if (!("movimientosDeStock" in tx) || !("niveles" in tx) || !("depositos" in tx)) {
    throw new Error(
      "descontar stock necesita la transacción compuesta con los repositorios de stock",
    );
  }
  return tx as TxDeApp;
}

/** El control de existencia negativa de stock (la confirmación que stock ya entiende: `stock.existencia_negativa`). */
const CONTROL_DE_NEGATIVO = "stock.existencia_negativa";

/**
 * El error de stock tal como lo entiende ventas: el rechazo por existencia negativa sin confirmar (`CONTROL_REQUIERE_CONFIRMACION`) pasa a su tipo propio con el
 * detalle de los artículos; el resto se devuelve igual (ventas lo envuelve en `STOCK_FALLIDO`).
 */
function comoErrorDeVentas(error: unknown): ErrorDelStock | ExistenciaNegativaSinConfirmar {
  if (
    typeof error === "object" &&
    error !== null &&
    (error as { error?: unknown }).error === "CONTROL_REQUIERE_CONFIRMACION"
  ) {
    const { detalle } = error as { detalle?: ExistenciaNegativaSinConfirmar["detalle"] };
    return { error: "EXISTENCIA_NEGATIVA_SIN_CONFIRMAR", detalle: detalle ?? [] };
  }
  return error as ErrorDelStock;
}

/** Los nombres de lo que la venta no descontó, para la consulta de ventas que se lo dice a quien cobra (DEC-STK-034). */
export function crearLecturaDeStockNoDescontado(
  reglas: ReglasDeEmpresa,
): LecturaDeStockNoDescontado {
  const puertos = crearPuertosDeStock({ reglas });
  return {
    nombresNoDescontadosEnTx: (tx, contexto, entrada) =>
      puertos.consumoDeStock.nombresNoDescontadosEnTx(comoTxDeApp(tx), contexto, entrada),
  };
}

export function crearStockDeVentas(reglas: ReglasDeEmpresa): StockDeVentas<object> {
  const puertos = crearPuertosDeStock({ reglas });
  return {
    controla: (tx, contexto, productoIds, sucursalId) =>
      puertos.articulosDeVenta.controla(comoTxDeApp(tx), contexto, productoIds, sucursalId),
    depositoDeVenta: (tx, contexto, sucursalId) =>
      puertos.depositoDeVenta.deVenta(comoTxDeApp(tx), contexto, sucursalId),
    async registrarSalidaEnTx(tx, contexto, entrada) {
      const { confirmoExistenciaNegativa, ...salida } = entrada;
      const r = await puertos.consumoDeStock.registrarSalidaPorVentaEnTx(
        comoTxDeApp(tx),
        contexto,
        {
          ...salida,
          ...(confirmoExistenciaNegativa === true ? { confirmaciones: [CONTROL_DE_NEGATIVO] } : {}),
        },
      );
      if (!r.ok) return err(comoErrorDeVentas(r.error));
      return {
        ok: true,
        valor: { movimientoId: r.valor.movimientoId, yaExistia: r.valor.yaExistia },
      };
    },
    registrarSinDescontarEnTx: (tx, contexto, entrada) =>
      puertos.consumoDeStock.registrarSinDescontarEnTx(comoTxDeApp(tx), contexto, {
        origen: {
          entidad:
            entrada.origen.tipo === "EJEMPLAR_DE_TICKET"
              ? "ejemplar_de_ticket"
              : "anulacion_de_item",
          id: entrada.origen.id,
        },
        sucursalId: entrada.sucursalId,
        renglones: entrada.renglones.map((r) => ({
          renglon: r.renglon,
          venta: {
            productoId: r.productoId,
            unidadDeVentaId: r.unidadDeVentaId,
            varianteVersionDeOpcionId: r.varianteVersionDeOpcionId ?? null,
            opciones: r.opciones.map((o) => o.versionDeOpcionId),
          },
          productoId: r.productoId,
          cantidad: r.cantidad,
          motivo: "SIN_DEPOSITO_DE_VENTA" as const,
        })),
      }),
    async registrarPerdidaEnTx(tx, contexto, entrada) {
      const r = await puertos.consumoDeStock.registrarSalidaPorPerdidaEnTx(
        comoTxDeApp(tx),
        contexto,
        { ...entrada, confirmaciones: [CONTROL_DE_NEGATIVO] },
      );
      if (!r.ok) return err(comoErrorDeVentas(r.error));
      return {
        ok: true,
        valor: { movimientoId: r.valor.movimientoId, yaExistia: r.valor.yaExistia },
      };
    },
    cerrarPendientesEnTx: (tx, contexto, entrada) =>
      puertos.reversionDeStock.cerrarPendientesDelEjemplar(comoTxDeApp(tx), contexto, entrada),
    async revertirSalidaEnTx(tx, contexto, entrada) {
      const r = await puertos.reversionDeStock.revertirPorOrigen(
        comoTxDeApp(tx),
        contexto,
        entrada,
      );
      if (!r.ok) return err(r.error as ErrorDelStock);
      const { anulacionId, habiaSalida, yaExistia } = r.valor;
      const devueltoAOcultos =
        anulacionId === null || yaExistia
          ? []
          : await puertos.reversionDeStock.ocultosQueRecibieron(
              comoTxDeApp(tx),
              contexto,
              anulacionId,
            );
      return {
        ok: true,
        valor: {
          habiaSalida,
          yaExistia,
          ...(devueltoAOcultos.length === 0 ? {} : { devueltoAOcultos }),
        },
      };
    },
    traducirFalla(error) {
      const traducida = traducirMovimiento<never>(err<ErrorDeStock>(error));
      return traducida.ok || traducida.error === error ? null : traducida.error;
    },
  };
}
