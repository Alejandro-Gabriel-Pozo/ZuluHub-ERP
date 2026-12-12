import {
  porcentajeParaDibujar,
  type FilaDeSucursal,
  type VistaPreviaArmada,
} from "./modelo-de-sucursales-del-portal";

/**
 * Mover y redimensionar las zonas del portal (variante B) sobre la vista previa: las cuentas del arrastre y del teclado, puras (sin React ni navegador). La zona es un rectángulo en PORCENTAJE de la imagen
 * (de 0 a 100): nunca sale de ella (izquierda + ancho y arriba + alto no pasan de 100) y mide al menos `TAMANO_MINIMO`. Los valores se redondean a un decimal. Esto es solo comodidad de la pantalla: lo que se
 * guarda lo valida el servidor igual (rango, que quepa en la imagen, una zona por sucursal). Prototipo aprobado: `portal-de-la-empresa.html` (arrastrar, manija de la esquina, flechas con Alt y Mayúscula).
 * Chequeo: `test/web/arrastre-de-zonas.test.ts`.
 */
export type CajaDeZona = Readonly<{ x: number; y: number; ancho: number; alto: number }>;

/** El tamaño mínimo de una zona, en % de la imagen (el del prototipo): más chica no se puede tocar. */
export const TAMANO_MINIMO = 5;
/** Lo que mueve una flecha, y lo que mueve con Mayúscula. */
export const PASO_CHICO = 1;
export const PASO_GRANDE = 5;

const redondear = (n: number): number => Math.round(n * 10) / 10;
const entre = (n: number, minimo: number, maximo: number): number =>
  Math.min(maximo, Math.max(minimo, n));

/** La zona movida con su esquina superior izquierda en (`x`, `y`): sin salirse de la imagen y con el mismo tamaño. */
export function moverA(caja: CajaDeZona, x: number, y: number): CajaDeZona {
  return {
    ...caja,
    x: redondear(entre(x, 0, 100 - caja.ancho)),
    y: redondear(entre(y, 0, 100 - caja.alto)),
  };
}

/** La zona con otro ancho y alto: mínimo `TAMANO_MINIMO` y sin pasar del borde de la imagen. */
export function cambiarTamanoA(caja: CajaDeZona, ancho: number, alto: number): CajaDeZona {
  return {
    ...caja,
    ancho: redondear(entre(ancho, TAMANO_MINIMO, 100 - caja.x)),
    alto: redondear(entre(alto, TAMANO_MINIMO, 100 - caja.y)),
  };
}

/** Una flecha del teclado: mueve (`dx`, `dy` valen -1, 0 o 1) de a `paso` por ciento, o cambia el tamaño si `tamano` (con Alt). */
export function conFlecha(
  caja: CajaDeZona,
  dx: number,
  dy: number,
  paso: number,
  tamano: boolean,
): CajaDeZona {
  return tamano
    ? cambiarTamanoA(caja, caja.ancho + dx * paso, caja.alto + dy * paso)
    : moverA(caja, caja.x + dx * paso, caja.y + dy * paso);
}

/** Lo que dibuja la vista previa (textos con punto, ya validados) como números; `null` si no es una zona. */
export function cajaDeLaZona(z: VistaPreviaArmada["zonas"][number]): CajaDeZona | null {
  const x = Number(z.izquierda);
  const y = Number(z.arriba);
  const ancho = Number(z.ancho);
  const alto = Number(z.alto);
  return [x, y, ancho, alto].every((n) => Number.isFinite(n)) ? { x, y, ancho, alto } : null;
}

/** Un porcentaje como se escribe en pantalla (con coma decimal): `10.5` → `"10,5"`. */
export const textoDelPorcentaje = (n: number): string => String(redondear(n)).replace(".", ",");

/** Los campos de la fila que cambia una caja: los mismos que escribe la persona, así arrastrar y escribir dan lo mismo. */
export const camposDeLaCaja = (
  caja: CajaDeZona,
): Pick<FilaDeSucursal, "zonaX" | "zonaY" | "zonaAncho" | "zonaAlto"> => ({
  zonaX: textoDelPorcentaje(caja.x),
  zonaY: textoDelPorcentaje(caja.y),
  zonaAncho: textoDelPorcentaje(caja.ancho),
  zonaAlto: textoDelPorcentaje(caja.alto),
});

/**
 * La caja con la que nace la zona de una sucursal que todavía no tiene (dueño, 12/12/2026, maqueta del portal aprobada): 30 % × 22 % de la imagen, en el primer lugar libre de una grilla de 3 columnas × 4 filas
 * (que no pisa a otra zona). Con la grilla llena toma el lugar que sigue en vuelta (las zonas se pisan y solo se marcan, como siempre). Existe para que haya algo que arrastrar: no escribe nada en el servidor, que valida igual
 * rango, que quepa en la imagen y una zona por sucursal.
 */
export const ANCHO_POR_DEFECTO = 30;
export const ALTO_POR_DEFECTO = 22;
const COLUMNAS_POR_DEFECTO = 3;
const LUGARES_POR_DEFECTO = 12;
const ORIGEN_POR_DEFECTO = 3;
const PASO_X_POR_DEFECTO = 31;
const PASO_Y_POR_DEFECTO = 24;

const lugarNumero = (i: number): CajaDeZona => ({
  x: ORIGEN_POR_DEFECTO + PASO_X_POR_DEFECTO * (i % COLUMNAS_POR_DEFECTO),
  y: ORIGEN_POR_DEFECTO + PASO_Y_POR_DEFECTO * Math.floor(i / COLUMNAS_POR_DEFECTO),
  ancho: ANCHO_POR_DEFECTO,
  alto: ALTO_POR_DEFECTO,
});

/** Dos cajas se pisan si comparten un área mayor que cero (tocarse por el borde no cuenta). */
const sePisanLasCajas = (a: CajaDeZona, b: CajaDeZona): boolean =>
  a.x < b.x + b.ancho && b.x < a.x + a.ancho && a.y < b.y + b.alto && b.y < a.y + a.alto;

/** El primer lugar de la grilla que no pisa a ninguna de las `ocupadas`; con la grilla llena, el que sigue en vuelta. */
export function cajaPorDefecto(ocupadas: readonly CajaDeZona[]): CajaDeZona {
  for (let i = 0; i < LUGARES_POR_DEFECTO; i++) {
    const lugar = lugarNumero(i);
    if (!ocupadas.some((o) => sePisanLasCajas(lugar, o))) return lugar;
  }
  return lugarNumero(ocupadas.length % LUGARES_POR_DEFECTO);
}

/** La zona escrita en una fila como números; `null` si no hay una zona completa y dibujable. */
function cajaDeLaFila(f: FilaDeSucursal): CajaDeZona | null {
  const t = [f.zonaX, f.zonaY, f.zonaAncho, f.zonaAlto].map(porcentajeParaDibujar);
  const [x, y, ancho, alto] = t.map((v) => (v === null ? Number.NaN : Number(v)));
  if (x === undefined || y === undefined || ancho === undefined || alto === undefined) return null;
  return [x, y, ancho, alto].every((n) => Number.isFinite(n)) ? { x, y, ancho, alto } : null;
}

const sinZonaEscrita = (f: FilaDeSucursal): boolean =>
  [f.zonaX, f.zonaY, f.zonaAncho, f.zonaAlto].every((v) => v.trim() === "");

/**
 * Las filas con la caja por defecto en cada sucursal con carta en línea que no tiene zona (los cuatro porcentajes vacíos), una tras otra sin pisarse entre sí ni con las que ya tienen. Una sucursal con algo escrito o
 * guardada (aunque esté oculta) no se toca. Puro y determinista: la misma lista da siempre las mismas cajas, así que la pantalla puede mostrarlas sin guardarlas y escribirlas todas juntas al primer cambio.
 */
export function conCajasPorDefecto(filas: readonly FilaDeSucursal[]): readonly FilaDeSucursal[] {
  const ocupadas = filas.flatMap((f) => {
    const caja = f.enLinea ? cajaDeLaFila(f) : null;
    return caja === null ? [] : [caja];
  });
  return filas.map((f) => {
    if (!f.enLinea || !sinZonaEscrita(f)) return f;
    const caja = cajaPorDefecto(ocupadas);
    ocupadas.push(caja);
    return { ...f, ...camposDeLaCaja(caja) };
  });
}
