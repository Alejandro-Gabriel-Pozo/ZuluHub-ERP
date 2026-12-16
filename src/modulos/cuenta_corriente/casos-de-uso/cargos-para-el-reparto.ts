import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { hoyEnArgentina } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import {
  cargosAbiertos,
  type CargoAbierto,
  type Reparto,
  type TxDeSaldos,
} from "../../saldos_de_partes/publico";
import type { TxDeCuentaCorriente } from "./contrato";

/**
 * Los cargos abiertos A_COBRAR de un cliente, leídos en la transacción de quien llama, con su distribución por centro de costo, para repartir una cobranza (T1b). Espejo de DEC-COM-040: si
 * alguno es de una sucursal fuera del alcance de quien cobra, `DEUDA_FUERA_DE_ALCANCE` («lo más antiguo» no se puede decidir sin ver toda la deuda). UNA sola lectura para el cobro y
 * para su vista previa: las dos reparten exactamente lo mismo.
 */
export async function cargosParaElReparto(
  tx: TxDeCuentaCorriente & TxDeSaldos,
  contexto: ContextoOperativo,
  clienteId: string,
): Promise<
  Resultado<
    Readonly<{
      cargos: readonly CargoAbierto[];
      distribuciones: ReadonlyMap<string, readonly Reparto[]>;
    }>,
    "DEUDA_FUERA_DE_ALCANCE"
  >
> {
  const hoy = hoyEnArgentina(contexto.ahora);
  if (!hoy.ok) throw new Error("invariante rota: el reloj del contexto no da una fecha");
  const abiertos = await cargosAbiertos(tx, contexto, clienteId, "A_COBRAR", hoy.valor);
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  const cargos: CargoAbierto[] = [];
  const distribuciones = new Map<string, readonly Reparto[]>();
  for (const a of abiertos) {
    const distribucion = await tx.asientos.distribucionDe(contexto.empresaId, a.asientoId);
    for (const r of distribucion) {
      if (r.centroDeCosto !== null && !exigirSucursal(alcance, sucursalId(r.centroDeCosto)).ok) {
        return err("DEUDA_FUERA_DE_ALCANCE");
      }
    }
    distribuciones.set(a.asientoId, distribucion);
    cargos.push({
      id: a.asientoId,
      venceEl: a.venceEl,
      registradoEn: a.registradoEn,
      pendiente: a.pendiente,
    });
  }
  return ok({ cargos, distribuciones });
}
