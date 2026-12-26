import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { PlatoCompartido } from "../persistencia/lectura-de-compartidas";
import type { Linea } from "../persistencia/modelo-de-cuentas";
import type { TxDeVentas } from "./contrato";

/**
 * Qué líneas de la cuenta que se cierra van a stock. Un plato compartido se cocinó una vez: lo descuenta la PRIMERA cuenta que lo cobra, sea cual sea la
 * parte (así anular o dejar sin cobrar una parte no lo pierde ni lo duplica). No descuenta si otra cuenta con una parte ya lo vendió (ticket sin anular), ni
 * si ninguna parte lo controlaba al dividir (como siempre: un compartido sin receta al agregarlo no se retro-descuenta), ni dos veces en la misma cuenta.
 * Dos cierres a la vez chocan en la serializable y uno se repite viendo al otro.
 */
export async function lineasQueDescuentan(
  tx: TxDeVentas,
  empresa: EmpresaId,
  vigentes: readonly Linea[],
): Promise<readonly Linea[]> {
  const compartidos = await tx.cuentas.partesCompartidas(
    empresa,
    vigentes.map((l) => l.id),
  );
  const vistos = new Set<string>();
  return vigentes.filter((l) => {
    const plato = compartidos.get(l.id);
    if (plato === undefined) return true;
    if (vistos.has(plato.raizId)) return false;
    vistos.add(plato.raizId);
    const loVendioOtra = plato.partes.some(
      (p) =>
        p.cuentaId !== l.cuentaId &&
        p.lineaEstado === "VIGENTE" &&
        p.cuentaEstado === "CERRADA" &&
        p.ticketEstado !== "ANULADO",
    );
    return !loVendioOtra && plato.partes.some((p) => p.controlaStock);
  });
}

/** ¿Queda otra parte de este plato en pie? Si queda, anular esta no toca el plato (se sigue haciendo); si es la última, hay que decir qué pasó con él. */
export function quedaOtraParteEnPie(plato: PlatoCompartido | undefined, lineaId: string): boolean {
  return (plato?.partes ?? []).some(
    (p) => p.lineaId !== lineaId && p.lineaEstado === "VIGENTE" && p.cuentaEstado !== "ANULADA",
  );
}
