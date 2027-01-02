import { porcentajeDesdeTexto } from "../../../primitivas/cantidad/porcentaje";
import { importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { BaseDeComision } from "../../../primitivas/dinero/comision";
import type { TxDeAgencias } from "./contrato";

/**
 * La base de la comisión de una habitación (DEC-RES-240), en un solo lugar: la suma de sus renglones pactados vigentes o, si no tiene renglones, su importe pactado suelto; sin ninguno, cero. Los consumos
 * no entran. La base de datos repite la misma regla (0512).
 */
export async function baseDeLaHabitacion(
  tx: Pick<TxDeAgencias, "renglonesPactados">,
  contexto: ContextoOperativo,
  estadia: Readonly<{ id: string; importePactado: string | null }>,
  porcentaje: string,
): Promise<BaseDeComision & Readonly<{ conPrecio: boolean }>> {
  const cargado =
    (await tx.renglonesPactados.total(contexto.empresaId, estadia.id)) ?? estadia.importePactado;
  const pactado = cargado ?? "0.00";
  return {
    // Sin precio NO es lo mismo que precio cero: una habitación sin precio no se liquida.
    conPrecio: cargado !== null,
    base: importeDesdeTexto(ARS, pactado),
    porcentaje: porcentajeDesdeTexto(porcentaje),
  };
}
