import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { CuentaId, EjemplarId } from "../dominio/identificadores";
import { detalleDeLaDevolucionDeStock } from "../dominio/stock-de-la-venta";
import type { TxDeVentas } from "./contrato";
import type { ErrorDeVentas } from "./errores";
import { platosADevolver } from "./platos-compartidos";
import type { StockDeVentas } from "./puertos-de-stock";

/**
 * Devuelve, en la transacción de la anulación, la salida de stock del ticket: lo propio (ejemplar original) y, aparte, los platos compartidos que ya no le quedan cobrados a ninguna otra cuenta.
 * Entrega los nombres de los productos OCULTOS que recibieron stock, para avisar (DEC-STK-041).
 */
export async function devolverStockDelTicket(
  tx: TxDeVentas,
  contexto: ContextoOperativo,
  stock: StockDeVentas<TxDeVentas>,
  ticket: Readonly<{
    empresaId: EmpresaId;
    cuentaId: CuentaId;
    numero: number;
    originalId: EjemplarId;
  }>,
): Promise<Resultado<readonly string[], ErrorDeVentas>> {
  const aOcultos = new Set<string>();
  const platos = await platosADevolver(tx, ticket.empresaId, ticket.cuentaId);
  // Lo que quedó «sin descontar» se cierra con el ticket, y lo ya descontado desde esa lista también vuelve.
  const desdeLaLista = [
    ...(await stock.cerrarPendientesEnTx(tx, contexto, {
      ejemplarId: ticket.originalId,
      incluye: (lineaId) => lineaId === null || !platos.seQuedan.has(lineaId),
    })),
  ];
  for (const [ejemplarId, lineas] of platos.deOtros) {
    desdeLaLista.push(
      ...(await stock.cerrarPendientesEnTx(tx, contexto, {
        ejemplarId,
        incluye: (lineaId) => lineaId !== null && lineas.has(lineaId),
      })),
    );
  }
  for (const id of [ticket.originalId, ...platos.origenes, ...desdeLaLista]) {
    const devuelto = await stock.revertirSalidaEnTx(tx, contexto, {
      origen: { tipo: "EJEMPLAR_DE_TICKET", id },
      accion: "tickets.corregir",
      detalle: detalleDeLaDevolucionDeStock(ticket.numero),
    });
    if (!devuelto.ok) return err({ error: "STOCK_FALLIDO", causa: devuelto.error });
    for (const nombre of devuelto.valor.devueltoAOcultos ?? []) aOcultos.add(nombre);
  }
  return ok([...aOcultos]);
}
