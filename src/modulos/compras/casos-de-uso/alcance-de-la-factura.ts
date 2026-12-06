import type { AlcanceDeSucursales } from "../../../capacidades/permisos/alcance";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { TxDeCompras } from "./contrato";

/**
 * La sucursal DESDE LA QUE SE CARGA una factura que llega sola (N3 y N4), para guardarla en `sucursal_de_carga_id` (0147; DEC-COM-167). La decide el servidor con el alcance de quien carga, nunca el pedido:
 *  - alcance de UNA sola sucursal: esa;
 *  - `TODAS` o varias sucursales: `null` (sin una sucursal única); quien carga con `TODAS` la anula por su alcance, y con varias parciales solo la anula quien tiene `TODAS` (falla cerrado, supuesto A);
 *  - alcance vacío: `SUCURSAL_FUERA_DE_ALCANCE` (quien no opera en ninguna sucursal no carga: DEC-COM-166, el alcance parcial carga solo para lo suyo).
 * Una regla, un lugar: la comparten `registrarFactura` y el reemplazo de una factura.
 */
export function sucursalDeCargaDe(
  alcance: AlcanceDeSucursales,
): Resultado<string | null, "SUCURSAL_FUERA_DE_ALCANCE"> {
  if (alcance === "TODAS") return ok(null);
  const [unica, otra] = alcance;
  if (unica === undefined) return err("SUCURSAL_FUERA_DE_ALCANCE");
  return ok(otra === undefined ? unica : null);
}

/**
 * ¿Quien pide puede ANULAR esta factura? (DEC-COM-165, sobre la visibilidad de DEC-COM-106; el comprobante ya está bloqueado.) `TODAS`: sí. Alcance parcial: la factura tiene que estar en su alcance
 * (`enElAlcance`: por la sucursal de su recepción o, si todavía no tiene recepción ni conciliación, porque la cargó él) y, SI TODAVÍA NO TIENE RECEPCIÓN, además `sucursal_de_carga_id` tiene que ser una
 * sucursal de su alcance de HOY: si se la quitaron, o la factura quedó sin dato (cargada antes de 0147, o con alcance de varias sucursales), solo la anula quien tiene `TODAS`. Quien no puede recibe
 * `false` y el caso de uso responde como «no existe». Sin persona falla cerrado.
 */
export async function puedeAnularLaFactura(
  tx: Pick<TxDeCompras, "autorizacion" | "comprobantesDeProveedor">,
  contexto: ContextoOperativo,
  persona: PersonaId | null,
  comprobante: Readonly<{ id: string; sucursalDeCargaId: string | null }>,
): Promise<boolean> {
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  if (alcance === "TODAS") return true;
  if (persona === null) return false;
  const { empresaId } = contexto;
  if (
    !(await tx.comprobantesDeProveedor.enElAlcance(empresaId, comprobante.id, alcance, persona))
  ) {
    return false;
  }
  if (!(await tx.comprobantesDeProveedor.sinRecepcionNiConciliacion(empresaId, comprobante.id))) {
    return true;
  }
  const propias: readonly string[] = alcance;
  return comprobante.sucursalDeCargaId !== null && propias.includes(comprobante.sucursalDeCargaId);
}
