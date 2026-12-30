import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { estaAbierta } from "../dominio/estadias";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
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
) {
  const cerrada: Resultado<null, "ESTADIA_CERRADA"> = err("ESTADIA_CERRADA");
  if (estaAbierta(estadia.estado)) return ok(null);
  if (estadia.estado !== "FINALIZADA") return cerrada;
  const puede = await exigirAccion(reglas, "estadias.ajustar_precio", () =>
    tx.autorizacion.delActor(contexto),
  );
  if (!puede.ok) return puede;
  if (precio.motivo === null) return err("MOTIVO_INVALIDO" as const);
  if (precio.modo === "MANUAL" && precio.motivoDeCortesia !== null) return cerrada;
  return ok(null);
}

/**
 * Los productos con los que se le puede poner precio: en una abierta, cualquiera (`null`); FINALIZADA, solo los que la estadía ya tuvo cargados alguna vez, vigentes o anulados (dueño, 29/12: que no
 * se carguen cosas en una estadía pasada). Si nunca tuvo ninguno, el conjunto queda vacío y después de la salida no se cobra: el precio se carga antes.
 */
export async function productosPropios(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadia: Estadia,
): Promise<ReadonlySet<string> | null> {
  if (estaAbierta(estadia.estado)) return null;
  return new Set(await tx.renglonesPactados.productosQueTuvo(contexto.empresaId, estadia.id));
}

/** ¿Ponerlo sumaría un producto que no es propio? Vale igual para la tarifa (sus conceptos) y para lo escrito a mano. */
export function sumaProductos(
  propios: ReadonlySet<string> | null,
  nuevos: readonly Readonly<{ productoId: string }>[],
): boolean {
  return propios !== null && nuevos.some((n) => !propios.has(n.productoId));
}
