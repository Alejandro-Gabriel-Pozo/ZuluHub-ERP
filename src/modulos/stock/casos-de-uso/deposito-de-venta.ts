import type { ContextoOperativo } from "../../../contexto/contexto";
import type { SucursalId } from "../../../primitivas/identificadores/marca";
import { claveDeNombre } from "../../../primitivas/texto/nombre-de-producto";
import { NOMBRE_DEL_DEPOSITO_DE_VENTA_AUTOMATICO } from "../dominio/deposito-de-venta";
import type { TxDeStock } from "./contrato";
import { idDerivado } from "./id-derivado";

export type TxParaDepositoDeVenta = Pick<TxDeStock, "depositos" | "auditoria">;

/**
 * LA función del depósito «De venta» automático, usada por el gancho de `crearSucursal` y por `controlarArticulo` (la primera sucursal de la
 * empresa no pasa por el gancho). Solo actúa en una sucursal SIN NINGÚN depósito: con uno cualquiera, la elección ya es de la empresa y no se
 * toca. Sin guard propio (la autorización es la de quien la llama). Idempotente: el id se deriva de la sucursal, y los índices únicos de la
 * base (nombre y «de venta» por sucursal) impiden dos aunque dos personas lo disparen a la vez. Se audita en la transacción de quien llama.
 * Previene una sucursal que vende sin depósito del que descontar.
 */
export async function asegurarDepositoDeVentaEnTx(
  tx: TxParaDepositoDeVenta,
  contexto: ContextoOperativo,
  sucursalId: SucursalId,
): Promise<void> {
  const { empresaId } = contexto;
  const existentes = await tx.depositos.listar(empresaId, { alcance: "TODAS", sucursalId });
  if (existentes.length > 0) return;
  const id = idDerivado(`deposito-de-venta|${sucursalId}`);
  const nombre = NOMBRE_DEL_DEPOSITO_DE_VENTA_AUTOMATICO;
  const insertado = await tx.depositos.insertar(empresaId, {
    id,
    sucursalId,
    nombre,
    nombreClave: claveDeNombre(nombre),
    uso: "NORMAL",
    deVenta: true,
  });
  if (!insertado) return;
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: contexto.personaId,
    accion: "DEPOSITO_CREADO",
    entidad: "deposito",
    entidadId: id,
    despues: { sucursalId, nombre, uso: "NORMAL", deVenta: true, origen: "automático" },
  });
}
