import { ErrorDeValor } from "../cantidad/errores";
import { formatearDecimalFijo, parsearDecimalFijo } from "../cantidad/decimal-fijo";
import { exactoDeImporte } from "../dinero/monto-exacto";
import { importeDesdeTexto } from "../dinero/importe";
import { prorratear } from "../dinero/prorrateo";
import { ARS } from "../dinero/moneda";
import { dividirRedondeando } from "../cantidad/redondeo-entero";
import {
  ALICUOTAS_DE_COMPROBANTE,
  esAlicuotaDeComprobante,
  FICHA_DE_TIPO_DE_COMPROBANTE,
  type AlicuotaDeComprobante,
  type TipoDeComprobanteFiscal,
} from "./tipos-de-comprobante";
import { POLITICA_VIGENTE } from "../dinero/redondeo";
import { err, ok, type Resultado } from "../resultado/resultado";

/**

 * (CVC-3c-2: vive en las primitivas porque lo usan el servidor y la pantalla de carga, que no puede importar los módulos: una sola regla.)
 * El desglose de un comprobante cargado a mano (CVC-2c): de sus líneas (concepto, alícuota e importe) sale TODO lo demás (neto gravado, no gravado, exento, IVA, total y el importe por
 * alícuota), siempre en centavos enteros (`bigint`, ARS) y con el redondeo definido acá. El servidor RECALCULA y no confía en lo que mande la pantalla; la base lo vuelve a comprobar al
 * confirmar (`ventas_cargadas_cuadrar`). Según la letra (la que dice el papel, v14 del brief):
 * - A discrimina: el importe de la línea es el NETO; el IVA de cada alícuota es (suma de los netos de esa alícuota) × alícuota, al centavo con la política vigente (`MITAD_SUBE_SIMETRICA`,
 *   la mitad sube); el total es neto + IVA y tiene que cerrar con el papel.
 * - B va con IVA incluido: el importe de la línea es el TOTAL del papel y el sistema deriva, por alícuota, neto = (suma de los importes de esa alícuota) ÷ (1 + alícuota) con la misma
 *   política e IVA = importe − neto: neto + IVA = importe siempre.
 * - C no discrimina IVA: el importe es neto y el IVA es cero.
 * - Factura T (cargada a mano): las líneas van con IVA incluido, como en B. El total del papel es MENOR: trae descontado el IVA devuelto al turista (lo resta quien valida el pedido).
 * El cálculo es POR ALÍCUOTA, como Facturación y como el papel; el resultado de cada alícuota se reparte entre sus líneas por restos mayores (`prorratear`, ADR-006: las partes suman
 * exactamente lo calculado y, en un empate, gana la primera línea), así que ningún centavo se pierde ni se inventa. Exento, no gravado y alícuota cero no llevan IVA en ninguna letra. Sin reloj ni azar.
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

/** El IVA de un neto (el de TODA una alícuota) a esa alícuota: neto × alícuota, al centavo con la política de redondeo vigente (la mitad sube). Exento y no gravado no llevan IVA. */
export function ivaDeUnNeto(netoEnCentavos: bigint, alicuota: AlicuotaDeComprobante): bigint {
  const centesimas = CENTESIMAS_DE_PUNTO[alicuota];
  if (centesimas === null) return 0n;
  return dividirRedondeando(netoEnCentavos * centesimas, 10000n, POLITICA_VIGENTE);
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

/** Reparte `totalEnCentavos` entre las líneas en proporción a `pesos`, por restos mayores (las partes suman EXACTAMENTE el total; en un empate gana la primera línea): el prorrateo de ADR-006. */
function repartir(totalEnCentavos: bigint, pesosEnCentavos: readonly bigint[]): bigint[] {
  const importe = (centavos: bigint) => importeDesdeTexto(ARS, importeATextoDeCentavos(centavos));
  return prorratear(
    importe(totalEnCentavos),
    pesosEnCentavos.map((peso) => exactoDeImporte(importe(peso))),
  ).map((parte) => parte.unidades);
}

export function calcularDesglose(
  tipo: TipoDeComprobanteFiscal | "FACTURA_T",
  lineas: readonly LineaPedida[],
): Resultado<Desglose, ErrorDeDesglose> {
  if (lineas.length < 1) return err("SIN_LINEAS");
  if (lineas.length > LINEAS_MAXIMAS_POR_COMPROBANTE) return err("DEMASIADAS_LINEAS");
  const letra = tipo === "FACTURA_T" ? "B" : FICHA_DE_TIPO_DE_COMPROBANTE[tipo].letra;
  const pedidas: {
    numero: number;
    conceptoId: string;
    alicuota: AlicuotaDeComprobante;
    importe: bigint;
  }[] = [];
  let sumaDeImportes = 0n;
  let numero = 1;
  for (const linea of lineas) {
    if (!esAlicuotaDeComprobante(linea.alicuota)) return err("ALICUOTA_INVALIDA");
    const importe = centavosDeUnImporte(linea.importe);
    if (importe === null) return err("IMPORTE_INVALIDO");
    pedidas.push({ numero, conceptoId: linea.conceptoId, alicuota: linea.alicuota, importe });
    sumaDeImportes += importe;
    numero += 1;
  }
  if (sumaDeImportes > MAXIMO_EN_CENTAVOS) return err("TOTAL_FUERA_DE_RANGO");

  // El IVA se calcula POR ALÍCUOTA (como Facturación y como el papel) y el resultado se reparte entre las líneas de esa alícuota sin perder ni inventar un centavo.
  const calculadas = new Map<number, LineaCalculada>();
  for (const alicuota of ALICUOTAS_DE_COMPROBANTE) {
    const delGrupo = pedidas.filter((l) => l.alicuota === alicuota);
    if (delGrupo.length === 0) continue;
    const importes = delGrupo.map((l) => l.importe);
    const sumaDelGrupo = importes.reduce((a, b) => a + b, 0n);
    let netos = importes;
    let ivas = importes.map(() => 0n);
    if (letra === "A") {
      ivas = repartir(ivaDeUnNeto(sumaDelGrupo, alicuota), importes);
    } else if (letra === "B") {
      netos = repartir(netoDeUnImporteConIva(sumaDelGrupo, alicuota), importes);
      ivas = importes.map((importe, i) => importe - (netos[i] ?? 0n));
    }
    delGrupo.forEach((l, i) => {
      calculadas.set(l.numero, {
        numero: l.numero,
        conceptoId: l.conceptoId,
        alicuota,
        netoEnCentavos: netos[i] ?? 0n,
        ivaEnCentavos: ivas[i] ?? 0n,
      });
    });
  }
  const lineasCalculadas = pedidas.map((l) => calculadas.get(l.numero) as LineaCalculada);

  let netoGravado = 0n;
  let noGravado = 0n;
  let exento = 0n;
  let iva = 0n;
  const agrupado = new Map<AlicuotaDeComprobante, { neto: bigint; iva: bigint }>();
  for (const l of lineasCalculadas) {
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
    lineas: lineasCalculadas,
    netoGravadoEnCentavos: netoGravado,
    noGravadoEnCentavos: noGravado,
    exentoEnCentavos: exento,
    ivaEnCentavos: iva,
    totalEnCentavos: total,
    porAlicuota,
  });
}
