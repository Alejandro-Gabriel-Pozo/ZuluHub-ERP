/** Lo que sale de una tarifa hacia las pantallas «Tarifas» (lista blanca). */
export type TarifaParaLaPantalla = Readonly<{
  id: string;
  nombre: string;
  redondeo: string;
  pausada: boolean;
  /** Va junta con la de otras sucursales. */
  compartida: boolean;
  version: number;
}>;

type TarifaLeida = Readonly<{
  id: string;
  nombre: string;
  redondeo: string;
  estado: string;
  version: number;
  compartidaId: string | null;
}>;

export const aTarifa = (t: TarifaLeida): TarifaParaLaPantalla => ({
  id: t.id,
  nombre: t.nombre,
  redondeo: t.redondeo,
  pausada: t.estado === "PAUSADA",
  compartida: t.compartidaId !== null,
  version: t.version,
});
