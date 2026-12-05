import {
  gastoPorRubroSucursalYMesDentro,
  type EntradaDelInformeDeGasto,
  type InformeDeGasto,
} from "../casos-de-uso/lectura-del-gasto-por-rubro";
import type { SalidasDelInformeDeGasto } from "../casos-de-uso/salidas-del-informe-de-gasto";
import { type Lector, type RDeConsulta } from "./comun";

export type { EntradaDelInformeDeGasto };

export function armarConsultasDelGastoPorRubro(
  leerConSnapshot: Lector,
  salidasDeCaja: SalidasDelInformeDeGasto | undefined,
) {
  return {
    /**
     * El gasto por rubro, sucursal y mes entre `desde` y `hasta` (GS-4): gastos de Compras más salidas de Caja, una sola lectura consistente. Guard `gastos.ver` y `costos.ver` (lleva importes); cada uno ve las filas de las
     * sucursales de su alcance. Se rechaza antes de leer.
     */
    gastoPorRubroSucursalYMes(
      contexto: Parameters<Lector>[0],
      entrada: EntradaDelInformeDeGasto,
    ): Promise<RDeConsulta<InformeDeGasto>> {
      return leerConSnapshot(contexto, ["gastos.ver", "costos.ver"], (tx) =>
        gastoPorRubroSucursalYMesDentro(tx, contexto, salidasDeCaja, entrada),
      ).then((r) => (r.ok ? r.valor : r));
    },
    /** Lo mismo para bajarlo a Excel: además exige `compras.exportar`. */
    exportarGastoPorRubroSucursalYMes(
      contexto: Parameters<Lector>[0],
      entrada: EntradaDelInformeDeGasto,
    ): Promise<RDeConsulta<InformeDeGasto>> {
      return leerConSnapshot(contexto, ["gastos.ver", "costos.ver", "compras.exportar"], (tx) =>
        gastoPorRubroSucursalYMesDentro(tx, contexto, salidasDeCaja, entrada),
      ).then((r) => (r.ok ? r.valor : r));
    },
  };
}
