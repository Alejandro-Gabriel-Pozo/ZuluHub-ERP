import type { AlcanceDeSucursales } from "../../../capacidades/permisos/alcance";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { cantidadDesdeTexto } from "../../../primitivas/cantidad/cantidad";
import { porcentajeDesdeTexto } from "../../../primitivas/cantidad/porcentaje";
import { compararVersiones as compararVersionesDeReceta } from "../dominio/costo-de-receta";
import type { ComposicionGuardada } from "../persistencia/modelo";
import type { TxDeConsultasDeStock } from "./contrato";
import {
  costearVersion,
  costoATexto,
  resolverComponentes,
  type CambioDeComponente,
  type ComparacionDeVersiones,
  type LadoDeUnCambio,
  type Resuelto,
} from "./lectura-de-recetas";

type Tx = TxDeConsultasDeStock;

/** Qué cambió entre dos versiones y, con `conCostos`, cuánto cambia el costo por unidad con los precios de hoy. */
export async function comparacionDeVersiones(
  tx: Tx,
  contexto: ContextoOperativo,
  alcance: AlcanceDeSucursales,
  desde: ComposicionGuardada,
  hasta: ComposicionGuardada,
  conCostos: boolean,
): Promise<ComparacionDeVersiones> {
  const resueltosDesde = await resolverComponentes(tx, contexto, desde);
  const resueltosHasta = await resolverComponentes(tx, contexto, hasta);
  const paraComparar = (rs: readonly Resuelto[]) =>
    rs.map((r) => ({
      clave: r.clave,
      bruto: cantidadDesdeTexto(r.cantidad),
      merma: porcentajeDesdeTexto(r.perdida),
    }));
  const porClave = new Map(
    [...resueltosDesde, ...resueltosHasta].map((r) => [r.clave, r] as const),
  );
  const deLaVersionDesde = new Map(resueltosDesde.map((r) => [r.clave, r] as const));
  const deLaVersionHasta = new Map(resueltosHasta.map((r) => [r.clave, r] as const));
  const ladoDe = (r: Resuelto | undefined): LadoDeUnCambio | null =>
    r === undefined ? null : { bruto: r.cantidad, unidadId: r.unidadId, merma: r.perdida };
  const cambios = compararVersionesDeReceta(
    paraComparar(resueltosDesde),
    paraComparar(resueltosHasta),
  ).map((cambio): CambioDeComponente => {
    const r = porClave.get(cambio.clave);
    return {
      productoId: r?.productoId ?? cambio.clave,
      nombre: r?.nombre ?? "",
      tipo: cambio.tipo,
      antes: ladoDe(deLaVersionDesde.get(cambio.clave)),
      ahora: ladoDe(deLaVersionHasta.get(cambio.clave)),
    };
  });
  const base = { productoId: desde.productoId, desde: desde.numero, hasta: hasta.numero, cambios };
  if (!conCostos) return base;
  const costoDesde = await costearVersion(tx, contexto, alcance, desde, 1, new Map());
  const costoHasta = await costearVersion(tx, contexto, alcance, hasta, 1, new Map());
  if (costoDesde === null || costoHasta === null) return base;
  const incompleto = costoDesde.incompleto || costoHasta.incompleto;
  return {
    ...base,
    costos: {
      moneda: "ARS",
      porUnidadDesde: costoATexto(costoDesde.costoPorUnidad),
      porUnidadHasta: costoATexto(costoHasta.costoPorUnidad),
      diferencia: incompleto
        ? null
        : costoATexto(costoHasta.costoPorUnidad - costoDesde.costoPorUnidad),
      incompleto,
    },
  };
}
