import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { SucursalId } from "../../../primitivas/identificadores/marca";
import {
  conPosicionesUnicas,
  lineasParaStockDe,
  renglonesParaStock,
  unidadesParaStock,
} from "../dominio/stock-de-la-venta";
import type { Linea } from "../persistencia/modelo-de-cuentas";
import { exigirAlcance } from "./comun";
import type { TxDeVentas } from "./contrato";
import type { ErrorDeVentas } from "./errores";
import { lineasQueDescuentan } from "./platos-compartidos";
import type { StockDeVentas } from "./puertos-de-stock";

type R<S> = Resultado<S, ErrorDeVentas>;

export type EntradaDeLoPerdido = Readonly<{
  /** La anulación: la identidad de la salida (una por anulación, aunque se repita). */
  anulacionId: string;
  sucursalId: SucursalId;
  linea: Linea;
  /** Texto decimal: lo anulado, entero o una parte. */
  cantidad: string;
}>;

/**
 * Descuenta lo que se anuló después de enviarlo y se perdió o se consumió. El stock todavía no había salido (sale al cerrar la cuenta, y solo lo vigente), así que si no se descuenta acá la
 * existencia queda de más. Las mismas reglas que el cierre deciden qué descuenta y cómo (platos compartidos, combos, recetas). `null`: no había nada que descontar (stock apagado, el
 * producto no controla, o la sucursal no tiene depósito de venta: la anulación no se frena por eso, el cliente está esperando, y queda anotado lo que no se descontó).
 */
export async function descontarLoPerdidoEnTx(
  tx: TxDeVentas,
  contexto: ContextoOperativo,
  stock: StockDeVentas<TxDeVentas> | undefined,
  entrada: EntradaDeLoPerdido,
): Promise<R<Readonly<{ movimientoId: string | null }>>> {
  const alcance = await exigirAlcance(tx, contexto, entrada.sucursalId);
  if (!alcance.ok) return alcance;
  const nada = ok({ movimientoId: null });
  if (stock === undefined) return nada;
  const marcadas = await lineasQueDescuentan(tx, contexto.empresaId, [entrada.linea]);
  if (marcadas.length === 0) return nada;
  const combos = await tx.lineasDeConjunto.deLasLineas(contexto.empresaId, [entrada.linea.id]);
  const paraStock = conPosicionesUnicas(
    marcadas.flatMap((l) => {
      const unidades = unidadesParaStock(combos.get(l.id));
      // Un combo se anula entero (su importe es fijo) y descuenta sus unidades selladas, como al cerrar; el resto, la cantidad anulada.
      return lineasParaStockDe(
        unidades === undefined ? { ...l, cantidad: entrada.cantidad } : l,
        unidades,
      );
    }),
  );
  const hoy = await stock.controla(
    tx,
    contexto,
    [...new Set(paraStock.map((l) => l.productoId))],
    entrada.sucursalId,
  );
  const aDescontar = paraStock.filter((l) => hoy.get(l.productoId)?.controla === true);
  if (aDescontar.length === 0) return nada;
  const deposito = await stock.depositoDeVenta(tx, contexto, entrada.sucursalId);
  const renglones = renglonesParaStock(aDescontar);
  if (!renglones.ok) return err("INVARIANTE_DE_VENTAS");
  if (deposito === null) {
    await stock.registrarSinDescontarEnTx(tx, contexto, {
      origen: { tipo: "ANULACION_DE_ITEM", id: entrada.anulacionId },
      sucursalId: entrada.sucursalId,
      renglones: renglones.valor,
    });
    return nada;
  }
  const salida = await stock.registrarPerdidaEnTx(tx, contexto, {
    origen: { tipo: "ANULACION_DE_ITEM", id: entrada.anulacionId },
    accion: "cuentas.anular_linea",
    depositoId: deposito.depositoId,
    hechoEn: contexto.ahora,
    renglones: renglones.valor,
  });
  if (!salida.ok) return err({ error: "STOCK_FALLIDO", causa: salida.error });
  return ok({ movimientoId: salida.valor.movimientoId });
}
