import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { CajaFuerte } from "../persistencia/repositorio-de-cajas-fuertes";
import { exigirAlcance } from "./comun";
import type { TxDeCaja } from "./contrato";

/** Las restricciones únicas con las que chocan dos pedidos iguales a la vez sobre la caja fuerte (el traspaso suma la de la pata de caja). */
export const UNICAS_DE_LA_CAJA_FUERTE = [
  "movimiento_de_caja_fuerte_clave_uk",
  "movimiento_de_caja_fuerte_saldo_inicial_uk",
  "movimiento_de_caja_fuerte_anula_uk",
  "movimiento_caja_clave_uk",
  "movimiento_caja_anula_uk",
] as const;

/** La fuerte de la entrada, ya dentro del alcance de la persona. La sucursal sale de la fuerte, nunca de un dato que mande la pantalla. */
export async function cargarCajaFuerte(
  tx: TxDeCaja,
  contexto: ContextoOperativo,
  id: string,
): Promise<Resultado<CajaFuerte, "CAJA_FUERTE_NO_ENCONTRADA" | ErrorDeAlcance>> {
  const fuerte = await tx.cajasFuertes.obtener(contexto.empresaId, id);
  if (fuerte === null) return err("CAJA_FUERTE_NO_ENCONTRADA");
  const alcance = await exigirAlcance(tx, contexto, fuerte.sucursalId);
  return alcance.ok ? ok(fuerte) : alcance;
}
