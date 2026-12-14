import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { TxDeCaja } from "./contrato";

/**
 * CCB-2 (DEC-CVC-029; dueño, 09/12/2026): no se devuelve plata de una cobranza de ticket mientras ALGUNO de sus cobros tenga un vínculo vigente con un comprobante de venta cargado: primero se
 * desvincula (gerente o administrador, con motivo). Lo usa `escribirDevolucionEnTx`, el cuerpo común de «Devolver» y de anular un ticket cobrado, así que ningún camino que devuelve plata lo esquiva.
 * El alcance es la COBRANZA entera (la devolución es por medio y por cobranza, no por cobro: no hay un «cobro devuelto»), el mismo criterio que el tope de lo devolvible.
 * CERRADURA: antes de mirar los vínculos toma `FOR UPDATE` las sesiones de los cobros que se pueden bloquear (las no cerradas: la base no deja `UPDATE` sobre una cerrada, y ahí vale el aislamiento serializable) y la
 * sesión vigente de la caja de donde sale la plata, en orden de identificador (dos devoluciones cruzadas entre dos cajas no se esperan en círculo). El vínculo toma la sesión de su cobro `FOR SHARE`: o se ve el vínculo
 * acá o el vínculo ve la devolución. Sin el puerto `cobrosConVinculoVigente`, falla cerrado (excepción, nada escrito).
 * La misma regla vale para devolver un INGRESO de dinero (T1a; DEC-CVC-029 habla de «devolver dinero» sin distinguir el origen): quien llama pasa el origen de los cobros
 * (la cobranza del ticket o `caja.movimiento_de_dinero` con el ingreso), y el alcance es ese origen entero.
 * Previene: devolver plata de un cobro que sigue vinculado a una factura y dejar la caja y la factura descuadradas.
 */
export async function exigirOrigenSinVinculo(
  tx: TxDeCaja,
  contexto: ContextoOperativo,
  cajaId: string,
  origen: Readonly<{ tipo: string; id: string }>,
): Promise<Resultado<undefined, "COBRO_CON_FACTURA_VINCULADA">> {
  const { empresaId } = contexto;
  if (tx.cobrosConVinculoVigente === undefined) {
    throw new Error("invariante rota: falta el puerto cobrosConVinculoVigente");
  }
  const cobros = await tx.cobros.deOrigen(empresaId, origen);
  const sesiones = new Set(cobros.map((c) => c.sesionId));
  const deLaCaja = await tx.sesiones.vigenteDeLaCaja(empresaId, cajaId);
  if (deLaCaja !== null) sesiones.add(deLaCaja.id);
  for (const id of [...sesiones].sort()) await tx.sesiones.obtenerParaEgresar(empresaId, id);
  const vinculados = await tx.cobrosConVinculoVigente(
    empresaId,
    cobros.map((c) => c.cobroId),
  );
  return vinculados.size > 0 ? err("COBRO_CON_FACTURA_VINCULADA") : ok(undefined);
}
