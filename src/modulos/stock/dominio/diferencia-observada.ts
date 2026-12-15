import { cantidadDesdeTexto } from "../../../primitivas/cantidad/cantidad";
import {
  formatearDecimalFijo,
  parsearDecimalFijo,
} from "../../../primitivas/cantidad/decimal-fijo";
import { dividirRedondeando } from "../../../primitivas/cantidad/redondeo-entero";
import { importeATexto, importeCero, restar } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { multiplicarPrecioPorCantidad } from "../../../primitivas/dinero/monto-exacto";
import { precioUnitarioDesdeTexto } from "../../../primitivas/dinero/precio-unitario";
import { POLITICA_VIGENTE, redondear } from "../../../primitivas/dinero/redondeo";
import { diasEntre } from "../../../primitivas/tiempo/dias";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { DECIMALES_DE_CANTIDAD, UNIDADES_POR_ENTERO } from "./movimiento";

/**
 * La «diferencia observada» por ingrediente, depósito y período (PR-STK-OBS, DEC-STK-022): dónde mirar cuando no se cargó la merma. SOLO PARA
 * MIRAR: no guarda, no cambia costo, receta, descuento de stock ni conteos. Un período es el tramo entre dos conteos aplicados CONSECUTIVOS del
 * mismo artículo en el mismo depósito; lo que pasó entre medio sale del libro y el faltante del conteo de cierre.
 *
 * Signo único (brief, «Repetición encontrada»): el faltante es POSITIVO cuando falta mercadería: `existencia a la hora − contada` del conteo de
 * cierre, BRUTO (Padre, 10/12/2026: lo marcado «ya había ocurrido cuando contaste» lo declara quien contó y no se descuenta). Es la ÚNICA
 * conversión del signo opuesto de `conteo.ts` (`contada − existencia`). `null` es «sin dato suficiente», nunca cero; un cero es un cero medido.
 *
 * Puro: sin reloj, sin azar, sin base. Cantidades y dinero como texto decimal exacto (ADR-006); redondeo con `POLITICA_VIGENTE`.
 */

/**
 * Parámetros de Diseño (brief §7 ter), una sola vez. La tolerancia de intervalo es de Diseño; los mínimos son SUPUESTOS (DEC-STK-022) hasta la fase de
 * observación. Cambiarlos es un cambio de Diseño con fecha y motivo en el brief. Previene: el mismo número escrito en la pantalla y en la consulta.
 */
export const PARAMETROS_DE_DIFERENCIA_OBSERVADA = {
  /** Días de calendario de Argentina: más que esto de diferencia con el intervalo anterior marca «Intervalo distinto». */
  toleranciaDeIntervaloEnDias: 1,
  /** Desde cuántos períodos se compara con el anterior y hay tendencia. */
  periodosParaTendencia: 2,
  /** Desde cuántos períodos hay factor observado y receta real; se calcula con los últimos tantos. */
  periodosParaRecetaReal: 5,
  /** Decimales del porcentaje y del faltante por día (lo que se muestra y con lo que se compara «estable»). */
  decimalesMostrados: 1,
  /** Decimales del factor observado y de la receta real. */
  decimalesDelFactor: 4,
} as const;

/**
 * La versión de receta (composición) con la que salió el consumo por venta del ingrediente en el período, y lo que esa versión pide de él.
 * `cantidad` y `unidadId` son `null` cuando el ingrediente no figura UNA vez como componente directo de esa versión (va por un elaborado
 * intermedio, o figura dos veces): no hay una cantidad declarada con la cual comparar.
 */
export type RecetaDelPeriodo = Readonly<{
  composicionId: string;
  productoId: string;
  /** Cantidad del ingrediente en esa versión (texto decimal, 4 decimales). */
  cantidad: string | null;
  unidadId: string | null;
}>;

/**
 * Lo que la lectura trae de un período, tal como está en el libro y en el conteo (texto decimal con signo, 4 decimales, en la unidad de stock).
 * `existenciaInicial` es la del libro al aplicar el conteo de apertura (`contada − marcado`): así el balance parte de donde partió el libro.
 */
export type PeriodoLeido = Readonly<{
  desde: Date;
  hasta: Date;
  fechaDesde: FechaCivil;
  fechaHasta: FechaCivil;
  existenciaInicial: string;
  comprasNetas: string;
  traspasosNetos: string;
  produccionNeta: string;
  /** Suma con signo de las salidas por venta y por producción, netas de sus anulaciones: negativa cuando se consumió. */
  consumoNeto: string;
  ajustesManualesNetos: string;
  /** Del conteo de cierre (`conteo_diferencia`). */
  existenciaALaHora: string;
  contadaFinal: string;
  /** Costo congelado del renglón del ajuste del conteo de cierre; `null` si no tiene costo o no hubo ajuste. */
  costoUnitario: string | null;
  recetas: readonly RecetaDelPeriodo[];
  /** Hubo consumo del ingrediente sin versión de receta (producción u opciones). */
  consumoSinReceta: boolean;
}>;

export type SentidoDeTendencia = "SUBE" | "BAJA" | "ESTABLE";

/**
 * La comparación de un período con el anterior. `puntos` es la diferencia de porcentaje (sobre los valores exactos, a 1 decimal, con signo) y
 * `diferenciaPorDia` la del faltante por día; `null` cuando alguno no se puede calcular o cuando es estable.
 */
export type ComparacionConElAnterior = Readonly<{
  sentido: SentidoDeTendencia;
  puntos: string | null;
  diferenciaPorDia: string | null;
}>;

export type PeriodoObservado = Readonly<{
  desde: string;
  hasta: string;
  fechaDesde: FechaCivil;
  fechaHasta: FechaCivil;
  duracionDias: number;
  intervaloDistinto: boolean;
  existenciaInicial: string;
  comprasNetas: string;
  traspasosNetos: string;
  produccionNeta: string;
  consumoTeorico: string;
  ajustesManualesNetos: string;
  existenciaTeoricaFinal: string;
  contadaFinal: string;
  /** Positivo = falta; negativo = sobra. */
  faltante: string;
  faltantePorDia: string | null;
  /** `null` si el consumo teórico no es positivo («sin consumo para comparar»). */
  porcentaje: string | null;
  sinConsumoParaComparar: boolean;
  /** Pesos con 2 decimales y signo; `null` si el ajuste del cierre no tiene costo. */
  valor: string | null;
  recetaCambio: boolean;
  afectaVariasRecetas: boolean;
  /** Siempre `null`: una venta sin receta no deja rastro guardado del ingrediente (no calculable; Padre, 10/12/2026). */
  ventasSinReceta: null;
  unicoConDiferencia: boolean;
  /** El libro de hoy no cierra con lo que el conteo vio (un movimiento cargado con hora anterior a un conteo ya aplicado; NV-1). */
  libroCambioDespuesDelConteo: boolean;
  comparacion: ComparacionConElAnterior | null;
}>;

export type RecetaReal = Readonly<{ cantidad: string; declarada: string; unidadId: string }>;

export type CalculoDeLaFila = Readonly<{
  periodos: readonly PeriodoObservado[];
  tendencia: ComparacionConElAnterior | null;
  factorObservado: string | null;
  recetaReal: RecetaReal | null;
}>;

const CANTIDAD = DECIMALES_DE_CANTIDAD;
const P = PARAMETROS_DE_DIFERENCIA_OBSERVADA;
const ESCALA_MOSTRADA = 10n ** BigInt(P.decimalesMostrados);
const ESCALA_DEL_FACTOR = 10n ** BigInt(P.decimalesDelFactor);

/** Un texto del libro que no es un decimal de 4 decimales es un defecto de la lectura, no un dato: se lanza (ADR-004). */
const unidades = (texto: string): bigint =>
  parsearDecimalFijo(texto, CANTIDAD, "diferencia observada");
const comoCantidad = (u: bigint): string => formatearDecimalFijo(u, CANTIDAD);
const dividir = (numerador: bigint, denominador: bigint): bigint =>
  dividirRedondeando(numerador, denominador, POLITICA_VIGENTE);

/** F ÷ T en porcentaje, en décimas (o la escala mostrada); `null` si T no es positivo. */
function porcentajeEnEscala(faltante: bigint, consumo: bigint): bigint | null {
  return consumo > 0n ? dividir(faltante * 100n * ESCALA_MOSTRADA, consumo) : null;
}

/** F ÷ días, en la escala mostrada de la unidad de stock; `null` con cero días (dos conteos en la misma fecha de negocio). */
function porDiaEnEscala(faltante: bigint, dias: number): bigint | null {
  return dias > 0 ? dividir(faltante * ESCALA_MOSTRADA, BigInt(dias) * UNIDADES_POR_ENTERO) : null;
}

const mostrado = (escalado: bigint | null): string | null =>
  escalado === null ? null : formatearDecimalFijo(escalado, P.decimalesMostrados);

/** Valor = F × costo, redondeado UNA vez (`POLITICA_VIGENTE`), con el signo de F. Un faltante cero vale cero aunque no haya costo. */
function valorDelFaltante(faltante: bigint, costoUnitario: string | null): string | null {
  if (faltante === 0n) return importeATexto(importeCero(ARS));
  if (costoUnitario === null) return null;
  const absoluto = redondear(
    multiplicarPrecioPorCantidad(
      ARS,
      precioUnitarioDesdeTexto(costoUnitario),
      cantidadDesdeTexto(comoCantidad(faltante < 0n ? -faltante : faltante)),
    ),
    POLITICA_VIGENTE,
  );
  return importeATexto(faltante < 0n ? restar(importeCero(ARS), absoluto) : absoluto);
}

type Medida = Readonly<{ faltante: bigint; consumo: bigint; dias: number }>;

/**
 * Compara un período con el anterior al redondeo que se muestra: si el porcentaje y el faltante por día son iguales, ESTABLE; si no, el sentido sale
 * del porcentaje (o del faltante por día cuando algún porcentaje no existe) y la diferencia se calcula sobre los valores exactos.
 */
export function compararConElAnterior(
  anterior: Medida,
  actual: Medida,
): ComparacionConElAnterior | null {
  const pctAnterior = porcentajeEnEscala(anterior.faltante, anterior.consumo);
  const pctActual = porcentajeEnEscala(actual.faltante, actual.consumo);
  const diaAnterior = porDiaEnEscala(anterior.faltante, anterior.dias);
  const diaActual = porDiaEnEscala(actual.faltante, actual.dias);
  const conPorcentaje = pctAnterior !== null && pctActual !== null;
  const conPorDia = diaAnterior !== null && diaActual !== null;
  if (!conPorcentaje && !conPorDia) return null;
  const porcentajeIgual = !conPorcentaje || pctAnterior === pctActual;
  const porDiaIgual = !conPorDia || diaAnterior === diaActual;
  if (porcentajeIgual && porDiaIgual) {
    return { sentido: "ESTABLE", puntos: null, diferenciaPorDia: null };
  }
  // Exactos: F1/T1 − F0/T0 = (F1·T0 − F0·T1) / (T1·T0), y F1/d1 − F0/d0 = (F1·d0 − F0·d1) / (d1·d0).
  const numeradorPct = actual.faltante * anterior.consumo - anterior.faltante * actual.consumo;
  const puntos = conPorcentaje
    ? dividir(numeradorPct * 100n * ESCALA_MOSTRADA, actual.consumo * anterior.consumo)
    : null;
  const numeradorDia =
    actual.faltante * BigInt(anterior.dias) - anterior.faltante * BigInt(actual.dias);
  const diferenciaPorDia = conPorDia
    ? dividir(
        numeradorDia * ESCALA_MOSTRADA,
        BigInt(actual.dias) * BigInt(anterior.dias) * UNIDADES_POR_ENTERO,
      )
    : null;
  const decide = conPorcentaje && !porcentajeIgual ? numeradorPct : numeradorDia;
  return {
    sentido: decide > 0n ? "SUBE" : "BAJA",
    puntos: mostrado(puntos),
    diferenciaPorDia: mostrado(diferenciaPorDia),
  };
}

const sumar = (valores: readonly bigint[]): bigint => valores.reduce((a, b) => a + b, 0n);

function recetaCambio(recetas: readonly RecetaDelPeriodo[]): boolean {
  const porProducto = new Map<string, Set<string>>();
  for (const r of recetas) {
    const versiones = porProducto.get(r.productoId) ?? new Set<string>();
    versiones.add(r.composicionId);
    porProducto.set(r.productoId, versiones);
  }
  return [...porProducto.values()].some((versiones) => versiones.size > 1);
}

function afectaVarias(periodo: PeriodoLeido): boolean {
  const productos = new Set(periodo.recetas.map((r) => r.productoId));
  return productos.size > 1 || (productos.size > 0 && periodo.consumoSinReceta);
}

/**
 * Factor observado y receta real, con los últimos `periodosParaRecetaReal` períodos: (ΣT + ΣF) ÷ ΣT y cantidad de la receta × factor, a 4 decimales,
 * calculados una sola vez sobre los exactos. Solo si TODOS esos períodos salieron con UNA misma versión de receta y nada fuera de ella; si no, `null`
 * (la diferencia de un ingrediente no se reparte entre recetas sin inventar).
 */
function recetaRealDe(
  leidos: readonly PeriodoLeido[],
  faltantes: readonly bigint[],
  consumos: readonly bigint[],
): { factor: string; receta: RecetaReal } | null {
  const n = P.periodosParaRecetaReal;
  if (leidos.length < n) return null;
  const desde = leidos.length - n;
  const ultimos = leidos.slice(desde);
  const primera = ultimos[0]?.recetas[0];
  if (primera === undefined || primera.cantidad === null || primera.unidadId === null) return null;
  const unaSola = ultimos.every(
    (p) =>
      !p.consumoSinReceta &&
      p.recetas.length === 1 &&
      p.recetas[0]?.composicionId === primera.composicionId,
  );
  if (!unaSola) return null;
  const consumo = sumar(consumos.slice(desde));
  const faltante = sumar(faltantes.slice(desde));
  if (consumo <= 0n) return null;
  const real = consumo + faltante;
  const declarada = unidades(primera.cantidad);
  const unidadId = primera.unidadId;
  return {
    factor: formatearDecimalFijo(dividir(real * ESCALA_DEL_FACTOR, consumo), P.decimalesDelFactor),
    receta: {
      cantidad: comoCantidad(dividir(declarada * real, consumo)),
      declarada: comoCantidad(declarada),
      unidadId,
    },
  };
}

/**
 * Calcula una fila (un artículo en un depósito) a partir de sus períodos en orden cronológico. Sin períodos, todo vacío: «faltan conteos».
 */
export function calcularDiferenciaObservada(leidos: readonly PeriodoLeido[]): CalculoDeLaFila {
  const faltantes = leidos.map((p) => unidades(p.existenciaALaHora) - unidades(p.contadaFinal));
  const consumos = leidos.map((p) => -unidades(p.consumoNeto));
  const dias = leidos.map((p) => diasEntre(p.fechaDesde, p.fechaHasta));
  const conDiferencia = faltantes.filter((f) => f !== 0n).length;
  const unico = leidos.length >= P.periodosParaTendencia && conDiferencia === 1;

  const periodos = leidos.map((p, i): PeriodoObservado => {
    const faltante = faltantes[i] ?? 0n;
    const consumo = consumos[i] ?? 0n;
    const duracion = dias[i] ?? 0;
    const inicial = unidades(p.existenciaInicial);
    const teoricoDelLibro =
      inicial +
      unidades(p.comprasNetas) +
      unidades(p.traspasosNetos) +
      unidades(p.produccionNeta) -
      consumo +
      unidades(p.ajustesManualesNetos);
    const existenciaALaHora = unidades(p.existenciaALaHora);
    const anterior =
      i > 0
        ? {
            faltante: faltantes[i - 1] ?? 0n,
            consumo: consumos[i - 1] ?? 0n,
            dias: dias[i - 1] ?? 0,
          }
        : null;
    return {
      desde: p.desde.toISOString(),
      hasta: p.hasta.toISOString(),
      fechaDesde: p.fechaDesde,
      fechaHasta: p.fechaHasta,
      duracionDias: duracion,
      intervaloDistinto:
        anterior !== null && Math.abs(duracion - anterior.dias) > P.toleranciaDeIntervaloEnDias,
      existenciaInicial: comoCantidad(inicial),
      comprasNetas: comoCantidad(unidades(p.comprasNetas)),
      traspasosNetos: comoCantidad(unidades(p.traspasosNetos)),
      produccionNeta: comoCantidad(unidades(p.produccionNeta)),
      consumoTeorico: comoCantidad(consumo),
      ajustesManualesNetos: comoCantidad(unidades(p.ajustesManualesNetos)),
      existenciaTeoricaFinal: comoCantidad(existenciaALaHora),
      contadaFinal: comoCantidad(unidades(p.contadaFinal)),
      faltante: comoCantidad(faltante),
      faltantePorDia: mostrado(porDiaEnEscala(faltante, duracion)),
      porcentaje: mostrado(porcentajeEnEscala(faltante, consumo)),
      sinConsumoParaComparar: consumo <= 0n,
      valor: valorDelFaltante(faltante, p.costoUnitario),
      recetaCambio: recetaCambio(p.recetas),
      afectaVariasRecetas: afectaVarias(p),
      ventasSinReceta: null,
      unicoConDiferencia: unico && faltante !== 0n,
      libroCambioDespuesDelConteo: teoricoDelLibro !== existenciaALaHora,
      comparacion:
        anterior === null
          ? null
          : compararConElAnterior(anterior, { faltante, consumo, dias: duracion }),
    };
  });
  const receta = recetaRealDe(leidos, faltantes, consumos);
  return {
    periodos,
    // El primer período no tiene anterior: con menos de `periodosParaTendencia` períodos la comparación del último ya es `null`.
    tendencia: periodos[periodos.length - 1]?.comparacion ?? null,
    factorObservado: receta?.factor ?? null,
    recetaReal: receta?.receta ?? null,
  };
}

/** Lo que el ranking necesita de una fila: el faltante y el valor de su último período. */
export type FilaParaOrdenar = Readonly<{
  nombreClave: string;
  articuloId: string;
  depositoId: string;
  ultimo: Readonly<{ faltante: string; valor: string | null }> | null;
}>;

/**
 * El ranking por VALOR del faltante (escenario 15: la carne de $ 18.000 antes que la harina de $ 6.000 aunque falten más gramos de harina): solo las
 * filas cuyo último período FALTA (F > 0) y tiene valor; sin sumar depósitos. Devuelve la posición (desde 1) de cada fila rankeada, por índice, y el
 * orden en que se listan: primero las rankeadas y después el resto, por nombre, artículo y depósito.
 */
export function ordenarPorValorDelFaltante(filas: readonly FilaParaOrdenar[]): {
  orden: readonly number[];
  posiciones: ReadonlyMap<number, number>;
} {
  const leidas = filas.map((fila, indice) => ({
    fila,
    indice,
    centavos: centavosDelFaltante(fila),
  }));
  type Leida = (typeof leidas)[number];
  const porNombre = (x: Leida, y: Leida): number =>
    comparar(x.fila.nombreClave, y.fila.nombreClave) ||
    comparar(x.fila.articuloId, y.fila.articuloId) ||
    comparar(x.fila.depositoId, y.fila.depositoId);
  const rankeadas: { indice: number; centavos: bigint; leida: Leida }[] = [];
  for (const leida of leidas)
    if (leida.centavos !== null)
      rankeadas.push({ indice: leida.indice, centavos: leida.centavos, leida });
  rankeadas.sort((x, y) => comparar(y.centavos, x.centavos) || porNombre(x.leida, y.leida));
  const resto = leidas.filter((x) => x.centavos === null).sort(porNombre);
  return {
    orden: [...rankeadas.map((x) => x.indice), ...resto.map((x) => x.indice)],
    posiciones: new Map(rankeadas.map((x, posicion) => [x.indice, posicion + 1])),
  };
}

/** El valor en centavos del último período si FALTA (F > 0) y tiene valor; si no, `null`: no entra al ranking. */
function centavosDelFaltante(fila: FilaParaOrdenar): bigint | null {
  const ultimo = fila.ultimo;
  if (ultimo === null || ultimo.valor === null || unidades(ultimo.faltante) <= 0n) return null;
  return parsearDecimalFijo(ultimo.valor, 2, "valor del faltante");
}

function comparar<T extends string | bigint>(a: T, b: T): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}
