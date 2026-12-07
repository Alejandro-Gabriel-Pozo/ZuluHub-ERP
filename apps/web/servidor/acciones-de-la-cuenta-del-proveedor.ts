import "server-only";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { permisosDeLaPersona } from "./permisos-de-la-persona";

/**
 * Las ofertas de la sección «Pagos» de la ficha del proveedor (Compras CP-2c-1). Solo ayuda para ofrecer o esconder botones: cada acción vuelve a pasar por el guard y el alcance dentro de su transacción. Pagar a cuenta y
 * registrar un anticipo piden `comprobantes_de_proveedor.pagar`; anular un pago o una retención, `comprobantes_de_proveedor.anular_pago`. Sin permisos leídos, todo cerrado.
 */
export type AccionesDeLaCuentaDelProveedor = Readonly<{ pagar: boolean; anularPago: boolean }>;

export async function accionesDeLaCuentaDelProveedor(
  contexto: ContextoOperativo,
): Promise<AccionesDeLaCuentaDelProveedor> {
  const permisos = await permisosDeLaPersona(contexto);
  const puede = (
    accion: "comprobantes_de_proveedor.pagar" | "comprobantes_de_proveedor.anular_pago",
  ) => permisos !== null && permisos.acciones.includes(accion);
  return {
    pagar: puede("comprobantes_de_proveedor.pagar"),
    anularPago: puede("comprobantes_de_proveedor.anular_pago"),
  };
}
