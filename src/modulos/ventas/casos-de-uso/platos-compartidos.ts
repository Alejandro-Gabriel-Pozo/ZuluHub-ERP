import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { CuentaId } from "../dominio/identificadores";
import { idDerivado } from "../dominio/id-derivado";
import type { PlatoCompartido } from "../persistencia/lectura-de-compartidas";
import type { Linea } from "../persistencia/modelo-de-cuentas";
import { lineasDeCuenta } from "./lecturas-de-cuenta";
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
    (p) =>
      p.lineaId !== lineaId &&
      p.lineaEstado === "VIGENTE" &&
      p.cuentaEstado !== "ANULADA" &&
      // Con el ticket anulado esa parte ya no está en pie: su plato volvió al stock y, si nadie más queda, hay que decir qué pasó con él.
      p.ticketEstado !== "ANULADO",
  );
}

/** El origen de la salida de UN plato compartido: el ejemplar original del ticket que lo descontó y el plato. Así se devuelve ese plato y nada más. */
const origenDelPlato = (ejemplarId: string, raizId: string): string =>
  idDerivado("salida_de_plato_compartido", ejemplarId, raizId);

export type SalidaDeUnCierre = Readonly<{ origenId: string; lineas: readonly Linea[] }>;

/**
 * Las salidas de stock de un cierre: una con las líneas propias (su origen es el ejemplar del ticket) y una APARTE por cada plato compartido. Previene: que anular este ticket devuelva un plato que otra
 * cuenta de la mesa ya cobró (DEC-SAL-027: el plato se descuenta una sola vez).
 */
export async function salidasDelCierre(
  tx: TxDeVentas,
  empresa: EmpresaId,
  marcadas: readonly Linea[],
  ejemplarId: string,
): Promise<readonly SalidaDeUnCierre[]> {
  const compartidos = await tx.cuentas.partesCompartidas(
    empresa,
    marcadas.map((l) => l.id),
  );
  const propias = marcadas.filter((l) => !compartidos.has(l.id));
  return [
    ...(propias.length === 0 ? [] : [{ origenId: ejemplarId, lineas: propias }]),
    ...marcadas.flatMap((l) => {
      const plato = compartidos.get(l.id);
      return plato === undefined
        ? []
        : [{ origenId: origenDelPlato(ejemplarId, plato.raizId), lineas: [l] }];
    }),
  ];
}

export type PlatosAlAnular = Readonly<{
  /** Orígenes de las salidas de los platos que vuelven. */
  origenes: readonly string[];
  /** Las líneas de ESTA cuenta cuyo plato otra cuenta sigue teniendo cobrado: no se tocan. */
  seQuedan: ReadonlySet<string>;
  /** Por cada ejemplar de OTRAS cuentas de un plato que vuelve, sus líneas de ese plato. */
  deOtros: ReadonlyMap<string, ReadonlySet<string>>;
}>;

/**
 * Al anular el ticket de una cuenta: de cada plato compartido suyo que ya no le queda cobrado a NINGUNA otra, los orígenes donde pudo descontarse (esta cuenta u otra de la mesa, aunque su ticket ya esté
 * anulado). El que no descontó no tiene salida y devolverlo no hace nada. Mientras otra cuenta lo tenga cobrado, el plato queda descontado. Dos anulaciones a la vez chocan en la serializable.
 */
export async function platosADevolver(
  tx: TxDeVentas,
  empresa: EmpresaId,
  cuentaId: CuentaId,
): Promise<PlatosAlAnular> {
  const vigentes = (await lineasDeCuenta(tx, empresa, cuentaId)).filter(
    (l) => l.estado === "VIGENTE",
  );
  const compartidos = await tx.cuentas.partesCompartidas(
    empresa,
    vigentes.map((l) => l.id),
  );
  const origenes = new Set<string>();
  const seQuedan = new Set<string>();
  const deOtros = new Map<string, Set<string>>();
  for (const [lineaId, { raizId, partes }] of compartidos) {
    const cobradoEnOtra = partes.some(
      (p) =>
        p.cuentaId !== cuentaId &&
        p.lineaEstado === "VIGENTE" &&
        p.cuentaEstado === "CERRADA" &&
        p.ticketEstado !== "ANULADO",
    );
    if (cobradoEnOtra) {
      seQuedan.add(lineaId);
      continue;
    }
    for (const otra of new Set(partes.map((p) => p.cuentaId))) {
      const ticket = await tx.tickets.obtenerPorCuenta(empresa, otra);
      if (ticket === null) continue;
      const original = await tx.tickets.ejemplarDeNumero(empresa, ticket.id, 1);
      if (original === null) throw new Error("el ticket no tiene su ejemplar original");
      origenes.add(origenDelPlato(original.id, raizId));
      if (otra === cuentaId) continue;
      const lineas = deOtros.get(original.id) ?? new Set<string>();
      for (const p of partes) if (p.cuentaId === otra) lineas.add(p.lineaId);
      deOtros.set(original.id, lineas);
    }
  }
  return { origenes: [...origenes], seQuedan, deOtros };
}
