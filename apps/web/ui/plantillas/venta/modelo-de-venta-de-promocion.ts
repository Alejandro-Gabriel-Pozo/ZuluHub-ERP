/**
 * De lo que quien vende elige en la hoja de una promoción a lo que acepta el servidor (E8-T10, PR-E1b): el modelo PURO que comparten el salón y el mostrador (una sola puerta; el mostrador se engancha en E2).
 * PURO: sin React ni servidor. Qué platos se ofrecen en cada lugar lo dice el servidor (`promocionesParaVender`, con las reglas del cobro); acá solo se arma la elección y se frena lo que no tiene
 * sentido mandar (un lugar sin elegir, una medida sin elegir, un grupo obligatorio sin decidir). El precio nunca se calcula acá: es el del combo, tal cual lo trae el servidor.
 */

import { normalizarParaBuscar } from "../../../../../src/capacidades/experiencia/vidriera/busqueda";

export type OpcionDeLaPromocion = Readonly<{ id: string; nombre: string }>;

export type GrupoDeLaPromocion = Readonly<{
  id: string;
  nombre: string;
  obligatorio: boolean;
  admiteVarias: boolean;
  opciones: readonly OpcionDeLaPromocion[];
}>;

export type PlatoDeLaPromocion = Readonly<{
  productoId: string;
  nombre: string;
  medidas: readonly OpcionDeLaPromocion[];
  grupos: readonly GrupoDeLaPromocion[];
}>;

export type LugarDeLaPromocion = Readonly<{
  cantidad: number;
  fijo: boolean;
  elegibles: readonly PlatoDeLaPromocion[];
}>;

/** Una promoción tal como la ofrece el servidor para vender (`precio`: texto decimal exacto, ARS). */
export type PromocionParaLaVenta = Readonly<{
  id: string;
  nombre: string;
  precio: string;
  lugares: readonly LugarDeLaPromocion[];
}>;

/** Lo que se eligió en UNA unidad de un lugar: el plato (solo si el lugar es a elegir), su medida (solo si ofrece varias) y las opciones por grupo. */
export type EleccionDeUnaUnidad = Readonly<{
  productoId: string | null;
  medidaId: string | null;
  opciones: Readonly<Record<string, readonly string[]>>;
}>;

/** Las elecciones de toda la promoción, por `posición:unidad` (desde 1). */
export type EstadoDeLaHoja = Readonly<Record<string, EleccionDeUnaUnidad>>;

/** Lo que sale de la hoja: la promoción y sus elecciones, con la forma que acepta `agregarPromocionAlPedido` (sin precio ni cantidad: el combo se vende de a uno). */
export type PromocionElegida = Readonly<{
  promocionId: string;
  elecciones: readonly Readonly<{
    posicion: number;
    unidad: number;
    productoId?: string;
    varianteOpcionId?: string;
    opcionIds: readonly string[];
  }>[];
}>;

export const claveDeLaUnidad = (posicion: number, unidad: number): string =>
  `${posicion}:${unidad}`;

export const SIN_ELEGIR: EleccionDeUnaUnidad = { productoId: null, medidaId: null, opciones: {} };

/** El plato de la elección dentro del lugar: el único de un lugar fijo, o el que se eligió en uno a elegir. */
export function platoElegido(
  lugar: LugarDeLaPromocion,
  eleccion: EleccionDeUnaUnidad,
): PlatoDeLaPromocion | null {
  if (lugar.fijo) return lugar.elegibles[0] ?? null;
  return lugar.elegibles.find((p) => p.productoId === eleccion.productoId) ?? null;
}

/** Cambia el plato de una unidad: la medida y las opciones del anterior no valen para el nuevo. */
export function elegirPlato(
  estado: EstadoDeLaHoja,
  clave: string,
  productoId: string,
): EstadoDeLaHoja {
  return { ...estado, [clave]: { productoId, medidaId: null, opciones: {} } };
}

export function elegirMedida(
  estado: EstadoDeLaHoja,
  clave: string,
  medidaId: string | null,
): EstadoDeLaHoja {
  return { ...estado, [clave]: { ...(estado[clave] ?? SIN_ELEGIR), medidaId } };
}

export function elegirOpciones(
  estado: EstadoDeLaHoja,
  clave: string,
  grupoId: string,
  ids: readonly string[],
): EstadoDeLaHoja {
  const actual = estado[clave] ?? SIN_ELEGIR;
  return { ...estado, [clave]: { ...actual, opciones: { ...actual.opciones, [grupoId]: ids } } };
}

const unidadesDe = (promocion: PromocionParaLaVenta) =>
  promocion.lugares.flatMap((lugar, i) =>
    Array.from({ length: lugar.cantidad }, (_, u) => ({ lugar, posicion: i + 1, unidad: u + 1 })),
  );

/** La unidad ya decidida (plato, medida si el plato ofrece varias y cada grupo obligatorio con alguna opción), o `null` mientras falte algo. */
function unidadDecidida(lugar: LugarDeLaPromocion, eleccion: EleccionDeUnaUnidad) {
  const plato = platoElegido(lugar, eleccion);
  if (plato === null) return null;
  const medida = plato.medidas.find((m) => m.id === eleccion.medidaId);
  if (plato.medidas.length > 0 && medida === undefined) return null;
  if (plato.grupos.some((g) => g.obligatorio && (eleccion.opciones[g.id] ?? []).length === 0)) {
    return null;
  }
  return { plato, medida };
}

/** ¿Está todo lo obligatorio decidido? */
export function sePuedeAgregarLaPromocion(
  promocion: PromocionParaLaVenta,
  estado: EstadoDeLaHoja,
): boolean {
  return promocionElegida(promocion, estado) !== null;
}

/** Lo que se manda al servidor, o `null` mientras falte algo. Solo van las opciones de los grupos del plato elegido, en el orden de sus grupos. */
export function promocionElegida(
  promocion: PromocionParaLaVenta,
  estado: EstadoDeLaHoja,
): PromocionElegida | null {
  if (promocion.lugares.length === 0) return null;
  const elecciones: PromocionElegida["elecciones"][number][] = [];
  for (const { lugar, posicion, unidad } of unidadesDe(promocion)) {
    const eleccion = estado[claveDeLaUnidad(posicion, unidad)] ?? SIN_ELEGIR;
    const decidida = unidadDecidida(lugar, eleccion);
    if (decidida === null) return null;
    const { plato, medida } = decidida;
    elecciones.push({
      posicion,
      unidad,
      ...(lugar.fijo ? {} : { productoId: plato.productoId }),
      ...(medida === undefined ? {} : { varianteOpcionId: medida.id }),
      opcionIds: plato.grupos.flatMap((g) => eleccion.opciones[g.id] ?? []),
    });
  }
  return { promocionId: promocion.id, elecciones };
}

/** Las promociones que se ven con ese texto de búsqueda: con la búsqueda vacía, todas; si no, las que tienen todas las palabras en el nombre (la misma búsqueda que los productos). Cada una sale una sola vez. */
export function promocionesVisibles(
  promociones: readonly PromocionParaLaVenta[],
  busqueda: string,
): readonly PromocionParaLaVenta[] {
  if (busqueda.trim() === "") return promociones;
  const palabras = normalizarParaBuscar(busqueda).split(" ");
  return promociones.filter((p) => {
    const nombre = normalizarParaBuscar(p.nombre);
    return palabras.every((palabra) => nombre.includes(palabra));
  });
}
