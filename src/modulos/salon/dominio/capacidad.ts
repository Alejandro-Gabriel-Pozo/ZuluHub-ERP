import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";

/**
 * CAPACIDAD OPERATIVA DEL SALÓN (dueño, 02/12/2026: «el nivel máximo de servicios que se puede producir con las instalaciones y el equipamiento propuestos; en un restaurante, la
 * cantidad total posible de mesas y tenedores (cubiertos)»). Reglas puras, sin base ni reloj:
 *  - La MESA lleva sillas (1 a 40). La capacidad de la sucursal es la suma de las sillas de sus mesas ACTIVAS; una mesa sin sillas cargadas no suma.
 *  - Al abrir la cuenta de una mesa se piden los comensales (1 a 99, obligatorios, sin valor por defecto: un valor inventado sesga la medición).
 *  - Más comensales que sillas AVISA y se REGISTRA (se tomó una silla de otro lado); nunca bloquea.
 *  - Al unir mesas, las sillas y los comensales se proponen como la SUMA y quien une puede corregirlos.
 * Los rangos los repite la base en sus CHECK (`mesa_sillas_ck`, `ocupacion_comensales_ck`, `ocupacion_sillas_ck`, `union_capacidad_ck`): una prueba de integración los compara.
 * Previene: una mesa «de 0 o 500 sillas», comensales inventados por defecto y un exceso de comensales que se pierda en silencio.
 */
export const SILLAS_MINIMAS_DE_MESA = 1;
export const SILLAS_MAXIMAS_DE_MESA = 40;
export const COMENSALES_MINIMOS = 1;
export const COMENSALES_MAXIMOS = 99;
/** Tope de las sillas de una cuenta: la de una mesa unida suma las de varias. */
export const SILLAS_MAXIMAS_DE_CUENTA = 99;

export type ErrorDeCapacidad = "SILLAS_INVALIDAS" | "COMENSALES_INVALIDOS";

const esEntero = (n: unknown): n is number => Number.isSafeInteger(n);

/** Las sillas de una mesa: entero de 1 a 40. Previene: una mesa con sillas decimales, negativas o absurdas. */
export function sillasDeMesa(sillas: number): Resultado<number, "SILLAS_INVALIDAS"> {
  return esEntero(sillas) && sillas >= SILLAS_MINIMAS_DE_MESA && sillas <= SILLAS_MAXIMAS_DE_MESA
    ? ok(sillas)
    : err("SILLAS_INVALIDAS");
}

/** Los comensales de una cuenta: entero de 1 a 99. Previene: una cuenta con 0 comensales (que no mide nada) o con un número inventado. */
export function comensalesDeCuenta(comensales: number): Resultado<number, "COMENSALES_INVALIDOS"> {
  return esEntero(comensales) &&
    comensales >= COMENSALES_MINIMOS &&
    comensales <= COMENSALES_MAXIMOS
    ? ok(comensales)
    : err("COMENSALES_INVALIDOS");
}

/** Las sillas de una cuenta (la de una unión puede sumar varias mesas): entero de 1 a 99. */
export function sillasDeCuenta(sillas: number): Resultado<number, "SILLAS_INVALIDAS"> {
  return esEntero(sillas) && sillas >= SILLAS_MINIMAS_DE_MESA && sillas <= SILLAS_MAXIMAS_DE_CUENTA
    ? ok(sillas)
    : err("SILLAS_INVALIDAS");
}

/** ¿Hay más comensales que sillas? Sin sillas cargadas no se puede decir (`false`): no hay con qué comparar. */
export function excedeLasSillas(comensales: number, sillas: number | null): boolean {
  return sillas !== null && comensales > sillas;
}

/** Lo que se sabe de una cuenta de mesa: comensales nulos = la cuenta es anterior a este registro; sillas nulas = la mesa no las tenía cargadas. */
export type CapacidadDeCuenta = Readonly<{ comensales: number | null; sillas: number | null }>;

/** Lo que propone y lo que queda al unir dos cuentas. Cero = sin dato (no entra la columna de la base). */
export type CapacidadDeUnion = Readonly<{
  sillasSumadas: number;
  comensalesSumados: number;
  /** Lo que queda: la suma, o lo que corrigió quien unió. Cero = sin dato. */
  sillas: number;
  comensales: number;
}>;

export type CorreccionDeUnion = Readonly<{
  sillas?: number | undefined;
  comensales?: number | undefined;
}>;

/**
 * Las sillas y los comensales de dos cuentas que se unen: la SUMA de lo que cada una sabe (lo que no sabe cuenta cero) y, si quien une los corrigió, lo corregido (validado: entero 1 a 99).
 * Una suma que pasa el tope se rechaza (quien une la corrige). Si no hay nada que registrar (suma cero y sin corrección) devuelve ceros y el caso de uso no escribe la ocupación. Puro.
 */
export function capacidadAlUnir(
  destino: CapacidadDeCuenta,
  origen: CapacidadDeCuenta,
  correccion: CorreccionDeUnion = {},
): Resultado<CapacidadDeUnion, ErrorDeCapacidad> {
  const sillasSumadas = (destino.sillas ?? 0) + (origen.sillas ?? 0);
  const comensalesSumados = (destino.comensales ?? 0) + (origen.comensales ?? 0);
  let sillas = sillasSumadas;
  if (correccion.sillas !== undefined) {
    const valida = sillasDeCuenta(correccion.sillas);
    if (!valida.ok) return valida;
    sillas = valida.valor;
  } else if (sillas > SILLAS_MAXIMAS_DE_CUENTA) {
    // Una suma que no entra no se recorta en silencio: quien une la corrige.
    return err("SILLAS_INVALIDAS");
  }
  let comensales = comensalesSumados;
  if (correccion.comensales !== undefined) {
    const valida = comensalesDeCuenta(correccion.comensales);
    if (!valida.ok) return valida;
    comensales = valida.valor;
  } else if (comensales > COMENSALES_MAXIMOS) {
    return err("COMENSALES_INVALIDOS");
  }
  return ok({
    sillasSumadas: Math.min(sillasSumadas, SILLAS_MAXIMAS_DE_CUENTA),
    comensalesSumados: Math.min(comensalesSumados, COMENSALES_MAXIMOS),
    sillas,
    comensales,
  });
}

/** Una mesa para sumar la capacidad. */
export type MesaParaCapacidad = Readonly<{ activa: boolean; sillas: number | null }>;

export type CapacidadDeLaSucursal = Readonly<{
  /** La suma de las sillas de las mesas activas con sillas cargadas. */
  sillas: number;
  /** Las mesas activas que todavía no tienen sillas cargadas (no suman). */
  mesasSinSillas: number;
}>;

export function capacidadDeLaSucursal(mesas: readonly MesaParaCapacidad[]): CapacidadDeLaSucursal {
  let sillas = 0;
  let mesasSinSillas = 0;
  for (const m of mesas) {
    if (!m.activa) continue;
    if (m.sillas === null) mesasSinSillas += 1;
    else sillas += m.sillas;
  }
  return { sillas, mesasSinSillas };
}

/**
 * El porcentaje de ocupación como entero, redondeado a mitad hacia arriba y con aritmética entera («45 de 60 = 75 %»). Sin capacidad no hay porcentaje (`null`).
 * Puede pasar de 100: hay más comensales que sillas.
 */
export function porcentajeDeOcupacion(comensales: number, sillas: number): number | null {
  if (!esEntero(comensales) || !esEntero(sillas) || comensales < 0 || sillas <= 0) return null;
  return Math.floor((200 * comensales + sillas) / (2 * sillas));
}
