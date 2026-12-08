import { ErrorDeValor } from "../../../primitivas/cantidad/errores";
import {
  formatearDecimalFijo,
  parsearDecimalFijo,
} from "../../../primitivas/cantidad/decimal-fijo";
import { dividirRedondeando } from "../../../primitivas/cantidad/redondeo-entero";
import {
  ALICUOTAS_DE_COMPROBANTE,
  esAlicuotaDeComprobante,
  FICHA_DE_TIPO_DE_COMPROBANTE,
  type AlicuotaDeComprobante,
  type TipoDeComprobanteFiscal,
} from "../../../primitivas/comprobante-fiscal/tipos-de-comprobante";
import { POLITICA_VIGENTE } from "../../../primitivas/dinero/redondeo";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";

/**
 * El desglose de un comprobante cargado a mano (CVC-2c): de sus líneas (concepto, alícuota e importe) sale TODO lo demás (neto gravado, no gravado, exento, IVA, total y el importe por
 * alícuota), siempre en centavos enteros (`bigint`, ARS) y con el redondeo definido acá. El servidor RECALCULA y no confía en lo que mande la pantalla; la base lo vuelve a comprobar al
 * confirmar (`ventas_cargadas_cuadrar`). Según la letra (la que dice el papel, v14 del brief):
 * - A discrimina: el importe de la línea es el NETO y el IVA es neto × alícuota, al centavo y hacia arriba en la mitad; el total es neto + IVA y tiene que cerrar con el papel.
 * - B va con IVA incluido: el importe de la línea es el TOTAL del papel y el sistema deriva neto = importe ÷ (1 + alícuota) redondeado como Facturación (la política vigente,
 *   `MITAD_SUBE_SIMETRICA`) e IVA = importe − neto: neto + IVA = importe siempre.
 * - C no discrimina IVA: el importe es neto y el IVA es cero.
 * Exento, no gravado y alícuota cero no llevan IVA en ninguna letra. Sin reloj ni azar.
 */

export const LINEAS_MAXIMAS_POR_COMPROBANTE = 100;

/** Lo que cabe en `numeric(18,2)` de la base (`< 10^16` pesos). */
const MAXIMO_EN_CENTAVOS = 10n ** 18n - 1n;

const DECIMALES = 2;

/** La alícuota de cada porcentaje, en centésimas de punto (21 % = 2100): enteros, sin `number` de por medio. */
const CENTESIMAS_DE_PUNTO: Readonly<Record<AlicuotaDeComprobante, bigint | null>> = {
  "0": 0n,
  "2.5": 250n,
  "5": 500n,
  "10.5": 1050n,
  "21": 2100n,
  "27": 2700n,
  EXENTO: null,
  NO_GRAVADO: null,
};

export type LineaPedida = Readonly<{
  conceptoId: string;
  alicuota: string;
  /** Decimal con hasta dos decimales, en pesos: en la letra A es el neto; en B, el importe final con IVA incluido; en C, el importe. */
  importe: string;
}>;

export type LineaCalculada = Readonly<{
  numero: number;
  conceptoId: string;
  alicuota: AlicuotaDeComprobante;
  netoEnCentavos: bigint;
  ivaEnCentavos: bigint;
}>;

export type ImportePorAlicuota = Readonly<{
  alicuota: AlicuotaDeComprobante;
  netoEnCentavos: bigint;
  ivaEnCentavos: bigint;
}>;

export type Desglose = Readonly<{
  lineas: readonly LineaCalculada[];
  netoGravadoEnCentavos: bigint;
  noGravadoEnCentavos: bigint;
  exentoEnCentavos: bigint;
  ivaEnCentavos: bigint;
  totalEnCentavos: bigint;
  /** Agrupado por alícuota, en el orden de `ALICUOTAS_DE_COMPROBANTE`. */
  porAlicuota: readonly ImportePorAlicuota[];
}>;

export type ErrorDeDesglose =
  | "SIN_LINEAS"
  | "DEMASIADAS_LINEAS"
  | "IMPORTE_INVALIDO"
  | "ALICUOTA_INVALIDA"
  | "TOTAL_FUERA_DE_RANGO";

/** Los centavos de un importe en pesos escrito como texto (hasta dos decimales, mayor que cero); `null` si no lo es. */
export function centavosDeUnImporte(texto: string): bigint | null {
  try {
    const centavos = parsearDecimalFijo(texto, DECIMALES, "importe");
    return centavos > 0n && centavos <= MAXIMO_EN_CENTAVOS ? centavos : null;
  } catch (e) {
    if (e instanceof ErrorDeValor) return null;
    throw e;
  }
}

export const importeATextoDeCentavos = (centavos: bigint): string =>
  formatearDecimalFijo(centavos, DECIMALES);

/** El IVA de un neto a una alícuota: neto × alícuota, al centavo y hacia arriba en la mitad. Exento y no gravado no llevan IVA. */
export function ivaDeUnNeto(netoEnCentavos: bigint, alicuota: AlicuotaDeComprobante): bigint {
  const centesimas = CENTESIMAS_DE_PUNTO[alicuota];
  if (centesimas === null) return 0n;
  return (netoEnCentavos * centesimas + 5000n) / 10000n;
}

/** El neto de un importe con IVA incluido: importe ÷ (1 + alícuota), con la política de redondeo vigente (la de Facturación). Exento, no gravado y alícuota cero no tienen IVA que sacar. */
export function netoDeUnImporteConIva(
  importeEnCentavos: bigint,
  alicuota: AlicuotaDeComprobante,
): bigint {
  const centesimas = CENTESIMAS_DE_PUNTO[alicuota];
  if (centesimas === null) return importeEnCentavos;
  return dividirRedondeando(importeEnCentavos * 10000n, 10000n + centesimas, POLITICA_VIGENTE);
}

export function calcularDesglose(
  tipo: TipoDeComprobanteFiscal,
  lineas: readonly LineaPedida[],
): Resultado<Desglose, ErrorDeDesglose> {
  if (lineas.length < 1) return err("SIN_LINEAS");
  if (lineas.length > LINEAS_MAXIMAS_POR_COMPROBANTE) return err("DEMASIADAS_LINEAS");
  const calculadas: LineaCalculada[] = [];
  let numero = 1;
  for (const linea of lineas) {
    if (!esAlicuotaDeComprobante(linea.alicuota)) return err("ALICUOTA_INVALIDA");
    const importe = centavosDeUnImporte(linea.importe);
    if (importe === null) return err("IMPORTE_INVALIDO");
    const letra = FICHA_DE_TIPO_DE_COMPROBANTE[tipo].letra;
    const neto = letra === "B" ? netoDeUnImporteConIva(importe, linea.alicuota) : importe;
    calculadas.push({
      numero,
      conceptoId: linea.conceptoId,
      alicuota: linea.alicuota,
      netoEnCentavos: neto,
      ivaEnCentavos:
        letra === "A" ? ivaDeUnNeto(neto, linea.alicuota) : letra === "B" ? importe - neto : 0n,
    });
    numero += 1;
  }
  let netoGravado = 0n;
  let noGravado = 0n;
  let exento = 0n;
  let iva = 0n;
  const agrupado = new Map<AlicuotaDeComprobante, { neto: bigint; iva: bigint }>();
  for (const l of calculadas) {
    if (l.alicuota === "EXENTO") exento += l.netoEnCentavos;
    else if (l.alicuota === "NO_GRAVADO") noGravado += l.netoEnCentavos;
    else netoGravado += l.netoEnCentavos;
    iva += l.ivaEnCentavos;
    const previo = agrupado.get(l.alicuota) ?? { neto: 0n, iva: 0n };
    agrupado.set(l.alicuota, {
      neto: previo.neto + l.netoEnCentavos,
      iva: previo.iva + l.ivaEnCentavos,
    });
  }
  const total = netoGravado + noGravado + exento + iva;
  if (total > MAXIMO_EN_CENTAVOS) return err("TOTAL_FUERA_DE_RANGO");
  const porAlicuota = ALICUOTAS_DE_COMPROBANTE.flatMap((alicuota) => {
    const suma = agrupado.get(alicuota);
    return suma === undefined
      ? []
      : [{ alicuota, netoEnCentavos: suma.neto, ivaEnCentavos: suma.iva }];
  });
  return ok({
    lineas: calculadas,
    netoGravadoEnCentavos: netoGravado,
    noGravadoEnCentavos: noGravado,
    exentoEnCentavos: exento,
    ivaEnCentavos: iva,
    totalEnCentavos: total,
    porAlicuota,
  });
}
