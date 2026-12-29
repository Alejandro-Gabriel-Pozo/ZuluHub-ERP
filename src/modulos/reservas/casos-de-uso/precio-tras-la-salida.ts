import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { estaAbierta } from "../dominio/estadias";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import type { Renglon } from "../persistencia/repositorio-de-precio";
import type { TxDeReservas } from "./contrato";
import type { PrecioLeido } from "./leer-precio";

/**
 * ¿Se le puede poner precio a las noches sin él de esta estadía? Abierta, sí (con el permiso de su forma de pactar, que ya se exigió). FINALIZADA (DEC-RES-124), solo para completar una noche que
 * quedó sin precio: además `estadias.ajustar_precio` y un motivo; no es una cortesía ni suma un producto que la estadía no tenga. Cancelada o sin presentarse, nunca.
 */
export async function admitePonerPrecio(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  estadia: Estadia,
  precio: PrecioLeido,
  vigentes: readonly Renglon[],
) {
  const cerrada: Resultado<null, "ESTADIA_CERRADA"> = err("ESTADIA_CERRADA");
  if (estaAbierta(estadia.estado)) return ok(null);
  if (estadia.estado !== "FINALIZADA") return cerrada;
  const puede = await exigirAccion(reglas, "estadias.ajustar_precio", () =>
    tx.autorizacion.delActor(contexto),
  );
  if (!puede.ok) return puede;
  if (precio.motivo === null) return err("MOTIVO_INVALIDO" as const);
  if (precio.modo === "MANUAL") {
    if (precio.motivoDeCortesia !== null) return cerrada;
    const ajeno = !vigentes.some((r) => r.productoId === precio.productoId);
    if (precio.productoId !== null && ajeno) return cerrada;
  }
  return ok(null);
}

/**
 * ¿Ponerlo sumaría un producto que la estadía finalizada no tenía? Vale para la tarifa (sus conceptos) igual que para lo escrito a mano (DEC-RES-123). Sin ninguna noche con precio no hay con qué
 * comparar y se permite: si no, esas noches no se podrían cobrar nunca.
 */
export function sumaProductos(
  estadia: Estadia,
  vigentes: readonly Renglon[],
  nuevos: readonly Readonly<{ productoId: string }>[],
): boolean {
  if (estaAbierta(estadia.estado) || vigentes.length === 0) return false;
  return nuevos.some((n) => !vigentes.some((v) => v.productoId === n.productoId));
}
