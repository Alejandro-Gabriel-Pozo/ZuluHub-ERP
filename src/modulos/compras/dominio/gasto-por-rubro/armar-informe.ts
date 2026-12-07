import {
  importeATexto,
  importeCero,
  importeDesdeTexto,
  sumar,
  type Importe,
} from "../../../../primitivas/dinero/importe";
import { ARS } from "../../../../primitivas/dinero/moneda";
import { exactoDeImporte } from "../../../../primitivas/dinero/monto-exacto";
import { prorratearConSobranteAlPrimero } from "../../../../primitivas/dinero/prorrateo";
import { repartoDelGasto, type ConceptoDelGasto } from "../reparto-del-gasto";
import type {
  AlcanceDelInforme,
  FilaDelInforme,
  GastoParaElInforme,
  InformeDeGasto,
  SalidaConFactura,
  SalidaParaElInforme,
} from "./datos";

/**
 * EL INFORME DE GASTO POR RUBRO, SUCURSAL Y MES (Compras, GS-4). Puro: sin base, reloj ni azar.
 *
 * Gastos: la sucursal sale de `repartoDelGasto` (la MISMA función que el cargo del gasto: una regla, un lugar) con la imputación vigente, y el reparto es POR CONCEPTO como el cargo: el neto de cada alícuota, el no gravado, el exento
 * y el IVA no computable (un concepto más), cada uno con el sobrante al primero. Lo que le toca a cada sucursal de un concepto se abre después entre los renglones (rubros) que lo aportan, en proporción a su importe y con el mismo sobrante
 * al primero: así lo que carga cada sucursal es EXACTAMENTE lo que repartió el cargo y el total del informe suma al centavo. SUPUESTO (DEC-COM-103): con varios rubros y varias sucursales en el MISMO gasto, el total de un rubro puede
 * diferir en centavos de su renglón (la matriz rubro × sucursal no puede ser exacta en filas y columnas a la vez); el de cada sucursal y el general no.
 * Importe de un gasto: neto + IVA no computable, sin percepciones ni otros tributos (decisión del dueño 04/12/2026; NV contador).
 *
 * Salidas: suman por su rubro, su sucursal imputada y el mes de su jornada. Una con marca vigente de un gasto no anulado NO suma y va a «salidas con factura»; es una sola decisión por salida (`gastoDeLaMarca`), así que nunca queda en los dos
 * lugares ni en ninguno.
 *
 * Alcance: quien no ve todas las sucursales ve solo las filas de las suyas (un gasto 60/40 aparece con su parte) y «sin sucursal» exige `TODAS`.
 */

type Celda = {
  rubroId: string | null;
  sucursalId: string | null;
  mes: string;
  compras: Importe;
  caja: Importe;
};

const ver = (alcance: AlcanceDelInforme, sucursalId: string | null): boolean =>
  alcance === "TODAS" || alcance.some((s) => s === sucursalId);

/** El orden fijo: lo que no es nulo ordenado por su texto y «nulo» (sin rubro, sin sucursal) al final. */
const comparar = (a: string | null, b: string | null): number => {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
};

/** Lo que un renglón aporta a un concepto del gasto: su rubro y su importe. */
type Aporte = Readonly<{ rubroId: string | null; importe: Importe }>;

/**
 * Los conceptos del gasto que se reparten POR SEPARADO, cada uno con los aportes de sus renglones: el neto de cada alícuota (`NO_GRAVADO` y `EXENTO` son «alícuotas» aparte; una factura B o C, sin discriminar, es la de `null`) y,
 * como un concepto más, el IVA no computable. El nombre de un concepto no importa: lo único que cuenta es qué renglones comparten el redondeo.
 */
function conceptosDelGasto(gasto: GastoParaElInforme): readonly (readonly Aporte[])[] {
  const netos = new Map<string | null, Aporte[]>();
  for (const r of gasto.renglones) {
    const aportes = netos.get(r.alicuota) ?? [];
    aportes.push({ rubroId: r.rubroId, importe: importeDesdeTexto(ARS, r.neto) });
    netos.set(r.alicuota, aportes);
  }
  const conceptos: (readonly Aporte[])[] = [...netos.values()];
  const noComputable = importeDesdeTexto(ARS, gasto.ivaNoComputable);
  if (noComputable.unidades > 0n) {
    const pesos = gasto.renglones.map((r) => importeDesdeTexto(ARS, r.iva));
    if (pesos.every((p) => p.unidades === 0n)) {
      throw new RangeError(`El gasto ${gasto.id} tiene IVA no computable y ningún renglón con IVA`);
    }
    const partes = prorratearConSobranteAlPrimero(noComputable, pesos.map(exactoDeImporte));
    conceptos.push(
      gasto.renglones.map((r, i) => ({
        rubroId: r.rubroId,
        importe: partes[i] ?? importeCero(ARS),
      })),
    );
  }
  return conceptos;
}

/** Lo que cada sucursal carga de un gasto, abierto por rubro: `[sucursal, rubro, importe]` (solo lo que vale más que cero). */
function partesDelGasto(
  gasto: GastoParaElInforme,
): readonly (readonly [string | null, string | null, Importe])[] {
  const conceptos = conceptosDelGasto(gasto);
  const reparto = repartoDelGasto(
    conceptos.map((aportes, i): ConceptoDelGasto => ({
      concepto: String(i),
      importe: aportes.reduce((suma, a) => sumar(suma, a.importe), importeCero(ARS)),
    })),
    gasto.imputaciones,
  );
  if (!reparto.ok) {
    throw new RangeError(`El gasto ${gasto.id} no se puede repartir: ${reparto.error}`);
  }
  const partes: (readonly [string | null, string | null, Importe])[] = [];
  for (const parte of reparto.valor) {
    conceptos.forEach((aportes, i) => {
      const suyo = parte.conceptos[String(i)] ?? importeCero(ARS);
      const abierto = prorratearConSobranteAlPrimero(
        suyo,
        aportes.map((a) => exactoDeImporte(a.importe)),
      );
      aportes.forEach((a, j) => {
        const importe = abierto[j] ?? importeCero(ARS);
        if (importe.unidades > 0n) partes.push([parte.sucursalId, a.rubroId, importe]);
      });
    });
  }
  return partes;
}

export type EntradaDelInforme = Readonly<{
  desde: string;
  hasta: string;
  mesDesde: string;
  mesHasta: string;
  alcance: AlcanceDelInforme;
  gastos: readonly GastoParaElInforme[];
  salidas: readonly SalidaParaElInforme[];
  /** El nombre de cada rubro (por id); un rubro que no está se ve como «Sin rubro». */
  rubros: ReadonlyMap<string, string>;
}>;

export function armarElInforme(entrada: EntradaDelInforme): InformeDeGasto {
  const { mesDesde, mesHasta, alcance, rubros } = entrada;
  const celdas = new Map<string, Celda>();
  const celda = (rubroId: string | null, sucursalId: string | null, mes: string): Celda => {
    const clave = JSON.stringify([rubroId, sucursalId, mes]);
    let c = celdas.get(clave);
    if (c === undefined) {
      c = { rubroId, sucursalId, mes, compras: importeCero(ARS), caja: importeCero(ARS) };
      celdas.set(clave, c);
    }
    return c;
  };
  const enElRango = (mes: string): boolean => mes >= mesDesde && mes <= mesHasta;
  const nombreDe = (rubroId: string | null): string | null =>
    (rubros as ReadonlyMap<string | null, string>).get(rubroId) ?? null;

  for (const gasto of entrada.gastos) {
    if (!enElRango(gasto.mes)) continue;
    for (const [sucursalId, rubroId, importe] of partesDelGasto(gasto)) {
      if (!ver(alcance, sucursalId)) continue;
      const c = celda(rubroId, sucursalId, gasto.mes);
      c.compras = sumar(c.compras, importe);
    }
  }

  const conFactura: SalidaConFactura[] = [];
  for (const salida of entrada.salidas) {
    if (!enElRango(salida.mes) || !ver(alcance, salida.sucursalId)) continue;
    if (salida.gastoDeLaMarca !== null) {
      conFactura.push({
        salidaId: salida.id,
        rubroId: salida.rubroId,
        rubro: nombreDe(salida.rubroId),
        sucursalId: salida.sucursalId,
        mes: salida.mes,
        importe: importeATexto(importeDesdeTexto(ARS, salida.importe)),
        gastoId: salida.gastoDeLaMarca,
      });
      continue;
    }
    const c = celda(salida.rubroId, salida.sucursalId, salida.mes);
    c.caja = sumar(c.caja, importeDesdeTexto(ARS, salida.importe));
  }

  const ordenadas = [...celdas.values()].sort(
    (a, b) =>
      comparar(a.mes, b.mes) ||
      comparar(nombreDe(a.rubroId), nombreDe(b.rubroId)) ||
      comparar(a.rubroId, b.rubroId) ||
      comparar(a.sucursalId, b.sucursalId),
  );
  let compras = importeCero(ARS);
  let caja = importeCero(ARS);
  const filas: FilaDelInforme[] = [];
  for (const c of ordenadas) {
    compras = sumar(compras, c.compras);
    caja = sumar(caja, c.caja);
    filas.push({
      rubroId: c.rubroId,
      rubro: nombreDe(c.rubroId),
      sucursalId: c.sucursalId,
      mes: c.mes,
      compras: importeATexto(c.compras),
      caja: importeATexto(c.caja),
      total: importeATexto(sumar(c.compras, c.caja)),
    });
  }
  conFactura.sort((a, b) => comparar(a.mes, b.mes) || comparar(a.salidaId, b.salidaId));
  return {
    desde: entrada.desde,
    hasta: entrada.hasta,
    mesDesde,
    mesHasta,
    filas,
    totales: {
      compras: importeATexto(compras),
      caja: importeATexto(caja),
      total: importeATexto(sumar(compras, caja)),
    },
    salidasConFactura: conFactura,
  };
}
