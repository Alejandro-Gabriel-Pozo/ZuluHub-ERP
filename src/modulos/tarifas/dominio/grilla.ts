import { COBRO_DE_LA_CLAVE, type ClaveDeOcupacion, type CobroDeConcepto } from "./cotizar";

/**
 * Qué precios pide una temporada (T2 de Reservas, P3b): las casillas de cada concepto para cada tipo de habitación, y a qué tipos les falta alguno. Es la MISMA regla para armar la grilla y para
 * avisar «Faltan precios», y sigue a `cotizar`: se pide todo concepto no incluido; los por menor, solo a los tipos que admiten menores. Puro: no calcula importes.
 */
export type TipoParaTarifar = Readonly<{
  id: string;
  maximoAdultos: number;
  maximoMenores: number;
  /** Los armados que admite alguna habitación de ese tipo. */
  armados: readonly string[];
}>;

export type CasillaDePrecio = Readonly<{
  clave: ClaveDeOcupacion;
  adultos: number | null;
  armadoId: string | null;
}>;

export type ConceptoATarifar = Readonly<{
  productoId: string;
  cobro: CobroDeConcepto;
  incluido: boolean;
}>;

export type ValorDeCasilla = CasillaDePrecio &
  Readonly<{ categoriaId: string; productoId: string }>;

const CLAVE_DEL_COBRO = Object.fromEntries(
  Object.entries(COBRO_DE_LA_CLAVE).map(([clave, cobro]) => [cobro, clave]),
) as Readonly<Record<CobroDeConcepto, ClaveDeOcupacion>>;

/** Las casillas de un concepto en un tipo: por armado, una por armado admitido; por cantidad de adultos, de 1 al máximo; por persona y por menor, una. */
export function casillasDe(
  cobro: CobroDeConcepto,
  tipo: TipoParaTarifar,
): readonly CasillaDePrecio[] {
  const clave = CLAVE_DEL_COBRO[cobro];
  if (clave === "ARMADO")
    return tipo.armados.map((armadoId) => ({ clave, adultos: null, armadoId }));
  if (clave === "ADULTOS") {
    return Array.from({ length: tipo.maximoAdultos }, (_, i) => ({
      clave,
      adultos: i + 1,
      armadoId: null,
    }));
  }
  if (clave === "MENOR" && tipo.maximoMenores === 0) return [];
  return [{ clave, adultos: null, armadoId: null }];
}

export const claveDeCasilla = (v: ValorDeCasilla): string =>
  `${v.categoriaId}|${v.productoId}|${v.clave}|${String(v.adultos)}|${String(v.armadoId)}`;

/** Los tipos a los que les falta algún precio, en el orden recibido. `valores`: los que rigen en la temporada. Un precio 0 («sin cargo») cuenta como cargado. */
export function tiposSinPrecio(
  conceptos: readonly ConceptoATarifar[],
  valores: readonly ValorDeCasilla[],
  tipos: readonly TipoParaTarifar[],
): readonly string[] {
  const cargadas = new Set(valores.map(claveDeCasilla));
  const falta = (tipo: TipoParaTarifar, c: ConceptoATarifar): boolean => {
    if (c.incluido) return false;
    const casillas = casillasDe(c.cobro, tipo);
    // Por armado y sin ningún armado admitido no hay cómo cargar el precio: la noche queda sin tarifa igual.
    if (casillas.length === 0) return c.cobro === "POR_ARMADO";
    return casillas.some(
      (casilla) =>
        !cargadas.has(
          claveDeCasilla({ ...casilla, categoriaId: tipo.id, productoId: c.productoId }),
        ),
    );
  };
  return tipos.filter((t) => conceptos.some((c) => falta(t, c))).map((t) => t.id);
}
