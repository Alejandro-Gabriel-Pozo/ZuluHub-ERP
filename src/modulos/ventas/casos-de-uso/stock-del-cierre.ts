import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { EjemplarId } from "../dominio/identificadores";
import {
  conPosicionesUnicas,
  lineasParaStockDe,
  renglonesParaStock,
  unidadesParaStock,
} from "../dominio/stock-de-la-venta";
import type { Linea } from "../persistencia/modelo-de-cuentas";
import type { TxDeVentas } from "./contrato";
import type { ErrorDeVentas } from "./errores";
import { lineasQueDescuentan } from "./platos-compartidos";
import type { ExistenciaNegativaSinConfirmar, StockDeVentas } from "./puertos-de-stock";

type R<S> = Resultado<S, ErrorDeVentas>;

/**
 * El paso 7 del cierre (E4 §3.10, decisión 132): la salida de stock de lo vendido, en la MISMA transacción que el número y el ticket. Solo si hay
 * puerto de stock y alguna línea vigente descuenta HOY (la receta o el artículo se miran al cerrar, no al agregar la línea: B3; `controla_stock` solo deja fuera las copias
 * COMPARTIDAS): si el módulo se apagó con la cuenta abierta, stock dice que nada controla y no se llama a nada (D146). El origen es el ejemplar original (una salida por ticket, aunque se
 * repita el cierre), la fecha de negocio es la del TICKET y la acción es la de ventas. Con stock activo y sin depósito de venta en la sucursal el cierre
 * falla cerrado (`STOCK_SIN_DEPOSITO_DE_VENTA`, P-3); un error de stock (existencia, depósito, producto) se devuelve y revierte todo el cierre.
 * La excepción `FALTA_RECETA` no sale de acá: una línea que descuenta tiene artículo o receta (si perdió la receta entre medio, la venta pasa, D140).
 */
export async function descontarStock(
  tx: TxDeVentas,
  contexto: ContextoOperativo,
  stock: StockDeVentas<TxDeVentas> | undefined,
  datos: Readonly<{
    sucursalId: string;
    vigentes: readonly Linea[];
    ejemplarId: EjemplarId;
    fechaDeNegocio: FechaCivil;
    /** La persona confirmó dejar existencias en negativo (`EXISTENCIA_NEGATIVA`); stock solo la hace valer con el control en `AVISAR`. */
    confirmoExistenciaNegativa: boolean;
  }>,
): Promise<R<null>> {
  if (stock === undefined) return ok(null);
  // B3 (dueño, 18/12/2026): la receta se mira al CERRAR. Una línea que no controlaba al agregarla entra igual a la consulta de stock, que dice si hoy controla
  // (así la receta cargada con la cuenta abierta descuenta). Los platos compartidos se descuentan una sola vez (`lineasQueDescuentan`).
  const marcadas = await lineasQueDescuentan(tx, contexto.empresaId, datos.vigentes);
  if (marcadas.length === 0) return ok(null);
  // E8 §3.5: la línea de un combo va a stock como sus unidades selladas (nunca el combo).
  const combos = await tx.lineasDeConjunto.deLasLineas(
    contexto.empresaId,
    marcadas.map((l) => l.id),
  );
  const paraStock = conPosicionesUnicas(
    marcadas.flatMap((l) => lineasParaStockDe(l, unidadesParaStock(combos.get(l.id)))),
  );
  const hoy = await stock.controla(
    tx,
    contexto,
    [...new Set(paraStock.map((l) => l.productoId))],
    datos.sucursalId,
  );
  const aDescontar = paraStock.filter((l) => hoy.get(l.productoId)?.controla === true);
  if (aDescontar.length === 0) return ok(null);
  const deposito = await stock.depositoDeVenta(tx, contexto, datos.sucursalId);
  if (deposito === null) return err("STOCK_SIN_DEPOSITO_DE_VENTA");
  const renglones = renglonesParaStock(aDescontar);
  if (!renglones.ok) return err("INVARIANTE_DE_VENTAS");
  const salida = await stock.registrarSalidaEnTx(tx, contexto, {
    origen: { tipo: "EJEMPLAR_DE_TICKET", id: datos.ejemplarId },
    accion: "cuentas.cerrar",
    depositoId: deposito.depositoId,
    hechoEn: contexto.ahora,
    fechaDeNegocio: datos.fechaDeNegocio,
    renglones: renglones.valor,
    confirmoExistenciaNegativa: datos.confirmoExistenciaNegativa,
  });
  if (salida.ok) return ok(null);
  // El rechazo por existencia negativa sin confirmar tiene su error propio (la pantalla pide confirmar y reenvía); el resto de stock, como siempre.
  return typeof salida.error === "object" &&
    salida.error.error === "EXISTENCIA_NEGATIVA_SIN_CONFIRMAR"
    ? err(salida.error as ExistenciaNegativaSinConfirmar)
    : err({ error: "STOCK_FALLIDO", causa: salida.error });
}
