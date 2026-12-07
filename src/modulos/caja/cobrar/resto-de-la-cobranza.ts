import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { Importe } from "../../../primitivas/dinero/importe";
import type { Resultado } from "../../../primitivas/resultado/resultado";
import {
  cobradoPorPar,
  decidirRestoPorPar,
  type CobroParaAgrupar,
  type ErrorDeResto,
  type ImporteDeUnPar,
} from "../dominio/resto-por-par";
import type { LineaDeDevolucion } from "../dominio/devolucion";
import type { RepositorioDeMovimientos } from "../persistencia/repositorio-de-movimientos";
import type { RepositorioDeMovimientosDeDinero } from "../persistencia/repositorio-de-movimientos-de-dinero";

/** El origen de lo que se devuelve hoy (la cobranza de un ticket de ventas), igual que la lista cerrada del dominio y de la base. */
const ORIGEN_DE_LA_COBRANZA = "ventas.cobranza_de_ticket" as const;

/**
 * Lo cobrado por par (medio, cuenta) VIGENTE de los cobros de una cobranza (con las correcciones de medio). La consulta de lo devoluble lo importa de acá porque una consulta no importa el dominio
 * (ADR-005): una sola regla de «con qué medio se cobró», en el dominio, y este archivo es la puerta de la consulta.
 */
export const cobradoPorMedioDeLosCobros = cobradoPorPar;

export type RestoDeLaCobranza = Readonly<{ lineas: readonly LineaDeDevolucion[]; total: Importe }>;

/**
 * Lo que queda por devolver de una cobranza, por par (medio, cuenta), leído de la base (VFCP-9): lo cobrado vigente (con las correcciones de medio) menos lo devuelto vigente por cada par
 * (las devoluciones anuladas no cuentan; el medio de cada línea sale de su egreso de caja). Es EL cálculo: anular un ticket cobrado lo usa para devolver y la hoja de la ficha para mostrar
 * lo que se va a devolver, así lo que se ve es lo que sale. Solo lee. Falla cerrado con los errores de `decidirRestoPorPar`.
 */
export async function restoDeLaCobranza(
  tx: Readonly<{
    movimientosDeDinero: Pick<
      RepositorioDeMovimientosDeDinero,
      "devolvibleDeOrigen" | "deDevolucionesDeOrigen"
    >;
    movimientos: Pick<RepositorioDeMovimientos, "obtener">;
  }>,
  empresaId: EmpresaId,
  cobranzaId: string,
  cobros: readonly CobroParaAgrupar[],
): Promise<Resultado<RestoDeLaCobranza, ErrorDeResto>> {
  const devolvible = await tx.movimientosDeDinero.devolvibleDeOrigen(
    empresaId,
    ORIGEN_DE_LA_COBRANZA,
    cobranzaId,
  );
  const devoluciones = await tx.movimientosDeDinero.deDevolucionesDeOrigen(
    empresaId,
    ORIGEN_DE_LA_COBRANZA,
    cobranzaId,
  );
  const devuelto: ImporteDeUnPar[] = [];
  for (const linea of devoluciones) {
    if (linea.anulada) continue;
    if (linea.movimientoId === null) {
      throw new Error("invariante rota: una devolución de cobranza sin su egreso");
    }
    const egreso = await tx.movimientos.obtener(empresaId, linea.movimientoId);
    if (egreso === null) throw new Error("invariante rota: un acto sin su egreso");
    devuelto.push({
      medioDePagoId: egreso.medioDePagoId,
      cuentaDeCobroId: egreso.cuentaDeCobroId,
      importe: linea.importe,
    });
  }
  return decidirRestoPorPar({ cobrado: cobradoPorPar(cobros), devuelto, devolvible });
}
