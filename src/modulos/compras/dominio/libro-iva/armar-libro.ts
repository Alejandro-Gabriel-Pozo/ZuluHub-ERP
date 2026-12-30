import { err, ok, type Resultado } from "../../../../primitivas/resultado/resultado";
import { diaCivilEnArgentina } from "../../../../primitivas/tiempo/instante-en-argentina";
import {
  FICHA_DE_TIPO_DE_COMPROBANTE,
  TIPOS_DE_TRIBUTO_QUE_SE_CARGAN,
  type TipoDeTributo,
  type TipoDeTributoQueSeCarga,
} from "../comprobante";
import { leerImporte, textoDeImporte } from "../decimal";
import {
  MESES_MAXIMOS_DE_LA_EXPORTACION,
  TAMANO_DE_TANDA_DE_LA_EXPORTACION,
} from "../exportacion/limites";
import {
  ALICUOTAS_DEL_LIBRO,
  type AlicuotaDelLibro,
  type ComprobanteParaElLibro,
  type FilaDelLibro,
  type LibroIvaCompras,
  type TotalesDelLibro,
} from "./datos";

/**
 * Armar el Libro IVA Compras (PR-LIVA-1) a partir de los comprobantes ya leídos. PURO: no lee la base, no mira el reloj y no escribe ningún texto de pantalla. Todo en centavos
 * enteros (`bigint`); nunca un `number` de dinero.
 *
 * Reglas del dueño (04/12/2026):
 *  - Un comprobante figura en el mes de su período (`periodo`; si no tiene, el de la fecha del comprobante) y SIGUE figurando ahí aunque después se anule: un mes ya presentado no cambia.
 *  - Su anulación es un registro NUEVO en el mes en que se anula (hora de Argentina), con los importes del original y el signo contrario: la suma de las dos filas da cero.
 *  - Una nota de crédito sale en negativo.
 *  - El crédito confirmado después (0335, DEC-COM-292) es una fila NUEVA en el mes de la confirmación, con el comprobante del que viene y solo el crédito; anularlo lo saca.
 *  - El crédito fiscal computable se lee tal como está guardado (lo calcula `calcularComprobante`); acá no se recalcula.
 * Chequeo: `armar-libro.test.ts`.
 */

/** El tope de filas de un libro (una regla, un lugar: el mismo que el de la exportación de compras). */
export { FILAS_MAXIMAS_DE_LA_EXPORTACION as FILAS_MAXIMAS_DEL_LIBRO } from "../exportacion/limites";
/** Cuántos comprobantes se leen por vuelta (el mismo que el de la exportación de compras). */
export const TAMANO_DE_TANDA_DEL_LIBRO = TAMANO_DE_TANDA_DE_LA_EXPORTACION;

// Stryker disable next-line Regex: equivalente; se prueba contra 7 caracteres (`slice(0, 7)`) y el patrón pide justo 7, así que quitar un ancla no cambia nada.
const MES = /^(\d{4})-(\d{2})$/;

export type ErrorDelPeriodoDelLibro = "PERIODO_INVALIDO";

/**
 * Los meses que cubre el pedido: del mes de `desde` al mes de `hasta`, ambos incluidos, hasta `MESES_MAXIMOS_DE_LA_EXPORTACION` meses. `desde` y `hasta` son fechas civiles
 * `AAAA-MM-DD` ya validadas por quien llama.
 */
export function mesesDelLibro(
  desde: string,
  hasta: string,
): Resultado<Readonly<{ mesDesde: string; mesHasta: string }>, ErrorDelPeriodoDelLibro> {
  const d = MES.exec(desde.slice(0, 7));
  const h = MES.exec(hasta.slice(0, 7));
  if (d === null || h === null || desde > hasta) return err("PERIODO_INVALIDO");
  const corridos = (Number(h[1]) - Number(d[1])) * 12 + (Number(h[2]) - Number(d[2]));
  if (corridos + 1 > MESES_MAXIMOS_DE_LA_EXPORTACION) return err("PERIODO_INVALIDO");
  return ok({ mesDesde: desde.slice(0, 7), mesHasta: hasta.slice(0, 7) });
}

/** El mes `AAAA-MM` en que figura un comprobante: su `periodo` si lo tiene; si no, el mes de la fecha del comprobante (último recurso, la fecha de negocio). */
export function mesDelComprobante(
  c: Pick<ComprobanteParaElLibro, "periodo" | "fechaDelComprobante" | "fechaDeNegocio">,
): string {
  return (c.periodo ?? c.fechaDelComprobante ?? c.fechaDeNegocio).slice(0, 7);
}

const centavos = (texto: string): bigint => {
  const v = leerImporte(texto);
  if (v === null) throw new Error(`Un importe de la base no es un decimal de pesos: ${texto}`);
  return v;
};

const esAlicuotaDelLibro = (texto: string): texto is AlicuotaDelLibro =>
  (ALICUOTAS_DEL_LIBRO as readonly string[]).includes(texto);

/** Una fila a partir de un comprobante con su multiplicador de signo (1 = tal cual, -1 = al revés). El signo de una nota de crédito y el de una anulación se componen. */
function filaDe(
  c: ComprobanteParaElLibro,
  tipoDeFila: FilaDelLibro["tipoDeFila"],
  mes: string,
  signo: 1n | -1n,
): FilaDelLibro {
  // Stryker disable next-line ArithmeticOperator: equivalente; el signo es 1n o -1n, y dividir por él da lo mismo que multiplicar.
  const con = (texto: string): string => textoDeImporte(centavos(texto) * signo);
  const ficha = FICHA_DE_TIPO_DE_COMPROBANTE[c.tipo];
  const confirmado = c.confirmacion?.creditoFiscal ?? "0.00";
  const anulacion = tipoDeFila === "ANULACION";
  const fila: FilaDelLibro = {
    comprobanteId: c.id,
    tipoDeFila,
    mes,
    fechaDelComprobante: c.fechaDelComprobante,
    tipo: c.tipo,
    clase: c.clase,
    letra: ficha.letra,
    codigoDeArca: ficha.codigo,
    puntoDeVenta: c.puntoDeVenta,
    numero: c.numero,
    proveedorCuit: c.proveedorCuit,
    proveedorRazonSocial: c.proveedorRazonSocial,
    naturaleza: c.naturaleza,
    porAlicuota: ALICUOTAS_DEL_LIBRO.flatMap((alicuota) => {
      const renglon = c.importesPorAlicuota.find((i) => i.alicuota === alicuota);
      return renglon === undefined
        ? []
        : [{ alicuota, neto: con(renglon.neto), iva: con(renglon.iva) }];
    }),
    netoGravado: con(c.netoGravado),
    noGravado: con(c.noGravado),
    exento: con(c.exento),
    iva: con(c.iva),
    tributos: TIPOS_DE_TRIBUTO_QUE_SE_CARGAN.flatMap((tipo) => {
      const suma = c.tributos
        .filter((t) => columnaDelTributo(t.tipo) === tipo)
        .reduce((acumulado, t) => acumulado + centavos(t.importe), 0n);
      // Stryker disable next-line ArithmeticOperator: equivalente; el signo es 1n o -1n, y dividir por él da lo mismo que multiplicar.
      return suma === 0n ? [] : [{ tipo, importe: textoDeImporte(suma * signo) }];
    }),
    tributosTotal: con(c.tributosTotal),
    total: con(c.totalCalculado),
    // La anulación saca también lo confirmado después.
    creditoFiscalComputable: textoDeImporte(
      (centavos(c.creditoFiscalComputable) + (anulacion ? centavos(confirmado) : 0n)) * signo,
    ),
    // Stryker disable next-line ConditionalExpression: equivalente; una fila de anulación solo se arma con el instante ya verificado (`filasDeUnComprobante` falla antes).
    anuladoEl: anulacion && c.anuladoEn !== null ? diaCivilEnArgentina(c.anuladoEn) : null,
    motivoDeAnulacion: anulacion ? c.motivoDeAnulacion : null,
    confirmadoEl: null,
  };
  if (tipoDeFila !== "CONFIRMACION" || c.confirmacion === null) return fila;
  // Solo el crédito: el neto, el IVA y el total ya figuran en la fila del comprobante y no se suman dos veces.
  const cero = textoDeImporte(0n);
  return {
    ...fila,
    porAlicuota: [],
    netoGravado: cero,
    noGravado: cero,
    exento: cero,
    iva: cero,
    tributos: [],
    tributosTotal: cero,
    total: cero,
    creditoFiscalComputable: con(confirmado),
    confirmadoEl: diaCivilEnArgentina(c.confirmacion.confirmadoEn),
  };
}

/**
 * Las filas que un comprobante aporta al rango de meses: la suya (si su mes cae en el rango) y la de su anulación (si está anulado y el mes de la anulación cae en el rango). Una
 * nota de crédito va en negativo; la anulación, con el signo contrario a la fila original.
 */
export function filasDeUnComprobante(
  c: ComprobanteParaElLibro,
  mesDesde: string,
  mesHasta: string,
): readonly FilaDelLibro[] {
  const signo: 1n | -1n = c.clase === "NOTA_DE_CREDITO" ? -1n : 1n;
  const filas: FilaDelLibro[] = [];
  const mes = mesDelComprobante(c);
  if (mes >= mesDesde && mes <= mesHasta) filas.push(filaDe(c, "COMPROBANTE", mes, signo));
  if (c.confirmacion !== null && centavos(c.confirmacion.creditoFiscal) !== 0n) {
    const mesDeLaConfirmacion = c.confirmacion.periodo.slice(0, 7);
    if (mesDeLaConfirmacion >= mesDesde && mesDeLaConfirmacion <= mesHasta) {
      filas.push(filaDe(c, "CONFIRMACION", mesDeLaConfirmacion, signo));
    }
  }
  if (c.estado === "ANULADO") {
    if (c.anuladoEn === null) {
      throw new Error(`El comprobante ${c.id} está anulado y no tiene el instante de la anulación`);
    }
    const mesDeLaAnulacion = diaCivilEnArgentina(c.anuladoEn).slice(0, 7);
    if (mesDeLaAnulacion >= mesDesde && mesDeLaAnulacion <= mesHasta) {
      filas.push(filaDe(c, "ANULACION", mesDeLaAnulacion, signo === 1n ? -1n : 1n));
    }
  }
  return filas;
}

const comparar = (a: string | number | null, b: string | number | null): number =>
  // Stryker disable next-line EqualityOperator: equivalente para `a <= b`; los iguales ya se devolvieron antes.
  a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1;

const ORDEN_DE_LAS_FILAS = { COMPROBANTE: 0, CONFIRMACION: 1, ANULACION: 2 } as const;

/** El orden del libro: por mes, fecha del comprobante, tipo, punto de venta y número; la anulación después de su comprobante. Estable y sin azar. */
export function ordenarElLibro(filas: readonly FilaDelLibro[]): readonly FilaDelLibro[] {
  return [...filas].sort(
    (a, b) =>
      comparar(a.mes, b.mes) ||
      comparar(a.fechaDelComprobante, b.fechaDelComprobante) ||
      comparar(a.codigoDeArca, b.codigoDeArca) ||
      comparar(a.puntoDeVenta, b.puntoDeVenta) ||
      comparar(a.numero, b.numero) ||
      comparar(a.comprobanteId, b.comprobanteId) ||
      comparar(ORDEN_DE_LAS_FILAS[a.tipoDeFila], ORDEN_DE_LAS_FILAS[b.tipoDeFila]),
  );
}

/** Las alícuotas que aparecen en las filas, en el orden de las columnas del libro. */
export function alicuotasQueAparecen(filas: readonly FilaDelLibro[]): readonly AlicuotaDelLibro[] {
  const presentes = new Set(filas.flatMap((f) => f.porAlicuota.map((p) => p.alicuota)));
  return ALICUOTAS_DEL_LIBRO.filter((a) => presentes.has(a));
}

/** La columna del libro de un tributo: la de su tipo, y «Otro tributo» para lo cargado sin clasificar, que no tiene rótulo propio (SUPUESTO, DEC-COM-221). */
const columnaDelTributo = (tipo: TipoDeTributo): TipoDeTributoQueSeCarga =>
  tipo === "PERCEPCION_SIN_CLASIFICAR" ? "OTRO_TRIBUTO" : tipo;

/** Las columnas de tributo que aparecen en las filas, en el orden en que se cargan. */
export function tributosQueAparecen(
  filas: readonly FilaDelLibro[],
): readonly TipoDeTributoQueSeCarga[] {
  const presentes = new Set(filas.flatMap((f) => f.tributos.map((t) => t.tipo)));
  return TIPOS_DE_TRIBUTO_QUE_SE_CARGAN.filter((t) => presentes.has(t));
}

/** Los totales de las columnas: la suma exacta de las filas (centavos enteros), con las anulaciones y las notas de crédito ya con su signo. */
export function totalesDelLibro(
  filas: readonly FilaDelLibro[],
  alicuotas: readonly AlicuotaDelLibro[],
  tributos: readonly TipoDeTributoQueSeCarga[],
): TotalesDelLibro {
  const suma = (valor: (f: FilaDelLibro) => string): string =>
    textoDeImporte(filas.reduce((acumulado, f) => acumulado + centavos(valor(f)), 0n));
  return {
    porAlicuota: alicuotas.map((alicuota) => ({
      alicuota,
      neto: suma((f) => f.porAlicuota.find((p) => p.alicuota === alicuota)?.neto ?? "0.00"),
      iva: suma((f) => f.porAlicuota.find((p) => p.alicuota === alicuota)?.iva ?? "0.00"),
    })),
    netoGravado: suma((f) => f.netoGravado),
    noGravado: suma((f) => f.noGravado),
    exento: suma((f) => f.exento),
    iva: suma((f) => f.iva),
    porTributo: tributos.map((tipo) => ({
      tipo,
      importe: suma((f) => f.tributos.find((t) => t.tipo === tipo)?.importe ?? "0.00"),
    })),
    tributosTotal: suma((f) => f.tributosTotal),
    total: suma((f) => f.total),
    creditoFiscalComputable: suma((f) => f.creditoFiscalComputable),
  };
}

/**
 * Cuántos comprobantes NO anulados tienen importe en «Otro tributo» (lo cargado así y lo «sin clasificar», que comparten columna). Uno anulado no cuenta aunque su anulación caiga fuera del rango y solo se vea su fila.
 */
export function contarEnOtroTributo(
  filas: readonly FilaDelLibro[],
  comprobantes: readonly ComprobanteParaElLibro[],
): number {
  const anulados = new Set(comprobantes.filter((c) => c.estado === "ANULADO").map((c) => c.id));
  return filas.filter(
    (f) => !anulados.has(f.comprobanteId) && f.tributos.some((t) => t.tipo === "OTRO_TRIBUTO"),
  ).length;
}

/** El libro completo de un rango de meses: las filas de todos los comprobantes, ordenadas, con las alícuotas que aparecen y los totales. */
export function armarElLibro(
  comprobantes: readonly ComprobanteParaElLibro[],
  periodo: Readonly<{ desde: string; hasta: string; mesDesde: string; mesHasta: string }>,
): LibroIvaCompras {
  const filas = ordenarElLibro(
    comprobantes.flatMap((c) => filasDeUnComprobante(c, periodo.mesDesde, periodo.mesHasta)),
  );
  const alicuotas = alicuotasQueAparecen(filas);
  const tributos = tributosQueAparecen(filas);
  const totales = totalesDelLibro(filas, alicuotas, tributos);
  const importesEnOtroTributo = contarEnOtroTributo(filas, comprobantes);
  return { ...periodo, filas, alicuotas, tributos, totales, importesEnOtroTributo };
}

export { esAlicuotaDelLibro };
