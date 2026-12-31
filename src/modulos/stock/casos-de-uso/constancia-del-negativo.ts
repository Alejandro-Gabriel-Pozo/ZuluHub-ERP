import { registroDeExcepcion } from "../../../capacidades/controles/decision";
import type { NivelDeControl } from "../../../capacidades/controles/nivel";
import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  cantidadConSignoATexto,
  cantidadConSignoDesdeTexto,
  type CantidadConSigno,
} from "../../../primitivas/cantidad/con-signo";
import type { DecisionDeNegativo } from "../dominio/control";
import type { ClaseDeMovimiento, RenglonDeLibro } from "../dominio/movimiento";
import { llaveDeSaldo } from "../persistencia/repositorio-de-movimientos";
import type { TxDeStock } from "./contrato";
import type { ControlDeStock, DetalleDeNegativo } from "./errores";

export const CONTROL_DE_NEGATIVO: ControlDeStock = "stock.existencia_negativa";

/** El saldo guardado como cantidad con signo: la única lectura del texto del saldo (el libro, los faltantes y la conciliación la comparten). */
export function saldoComoCantidad(texto: string): CantidadConSigno {
  const leido = cantidadConSignoDesdeTexto(texto);
  if (!leido.ok) throw new RangeError("stock: el saldo guardado no es una cantidad");
  return leido.valor;
}

/** Los saldos que quedarían (o quedaron) en negativo, con el producto de cada artículo, para el detalle de los errores del control. */
export async function detalleDeNegativos(
  tx: TxDeStock,
  contexto: ContextoOperativo,
  decision: DecisionDeNegativo,
): Promise<readonly DetalleDeNegativo[]> {
  const articulos = await tx.articulosDeStock.porIds(
    contexto.empresaId,
    decision.negativos.map((n) => n.articuloId),
  );
  const productoDe = new Map(articulos.map((a) => [a.id, a.productoId]));
  return decision.negativos.map((n) => ({
    productoId: productoDe.get(n.articuloId) ?? n.articuloId,
    depositoId: n.depositoId,
    existenciaResultante: cantidadConSignoATexto(n.existenciaResultante),
  }));
}

/** Un saldo que quedó en negativo, en la auditoría `CONTROL_EXCEPCION`: la única forma en que se escribe (la lee Excepciones). */
export async function registrarExcepcionDeNegativo(
  tx: TxDeStock,
  contexto: ContextoOperativo,
  movimientoId: string,
  nivel: NivelDeControl,
  confirmado: boolean,
  negativo: DetalleDeNegativo,
): Promise<void> {
  const registro = registroDeExcepcion(
    { control: CONTROL_DE_NEGATIVO, nivel, confirmado },
    { entidad: "movimiento_de_stock", entidadId: movimientoId },
  );
  await tx.auditoria.registrar({
    empresaId: contexto.empresaId,
    actorPersonaId: contexto.personaId,
    accion: registro.accion,
    entidad: registro.entidad,
    entidadId: registro.entidadId,
    despues: { ...registro.despues, ...negativo },
  });
}

/**
 * Constancia del negativo de lo que el control no mira (ajustes, anulaciones y conteos): no se frenan, pero cada saldo que dejan en negativo queda en la auditoría como excepción, igual que en una salida, y sale en
 * Excepciones. Se lee DESPUÉS de escribir: el saldo ya lo aplicó el disparador y su fila queda bloqueada hasta confirmar, así que es el que quedó.
 */
export async function dejarConstanciaDelNegativo(
  tx: TxDeStock,
  contexto: ContextoOperativo,
  pedido: Readonly<{ clase: ClaseDeMovimiento; depositoId: string }>,
  movimientoId: string,
  renglones: readonly RenglonDeLibro[],
): Promise<void> {
  if (pedido.clase === "SALIDA" || pedido.clase === "TRANSFERENCIA") return;
  const restan = new Map(
    renglones
      .filter((r) => r.cantidad.unidades < 0n)
      .map((r) => [llaveDeSaldo(r.depositoId, r.articuloId), r]),
  );
  if (restan.size === 0) return;
  const saldos = await tx.movimientosDeStock.leerSaldos(
    contexto.empresaId,
    [...restan.values()].map((r) => ({ depositoId: r.depositoId, articuloId: r.articuloId })),
    false,
  );
  const negativos = [...restan.entries()].flatMap(([llave, r]) => {
    const queda = saldoComoCantidad(saldos.get(llave) ?? "0");
    return queda.unidades < 0n
      ? [
          {
            depositoId: r.depositoId,
            articuloId: r.articuloId,
            existenciaResultante: queda,
            confirmado: false,
          },
        ]
      : [];
  });
  if (negativos.length === 0) return;
  const deposito = await tx.depositos.obtener(contexto.empresaId, pedido.depositoId);
  if (deposito === null) throw new Error("stock: el depósito del movimiento no existe");
  const nivel = await tx.niveles.nivel(
    CONTROL_DE_NEGATIVO,
    { empresaId: contexto.empresaId, sucursalId: deposito.sucursalId },
    true,
  );
  const detalle = await detalleDeNegativos(tx, contexto, {
    resultado: "PASA_CON_EXCEPCION",
    negativos,
  });
  for (const excepcion of detalle) {
    await registrarExcepcionDeNegativo(tx, contexto, movimientoId, nivel, false, excepcion);
  }
}
