import {
  texto,
  type DiccionarioResuelto,
} from "../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Lo que la barra de arriba dice de la sucursal (dueño, 02/12/2026, maqueta «Sucursal en la barra»): siempre el nombre de la sucursal con la que se trabaja, aun con una sola, y con varias un
 * botón que abre la lista. Puro: sin React ni servidor. Los textos salen del catálogo (ya aprobados: «Sucursal», «Elegí una sucursal» y «{nombre} · Cerrada»); acá no se arma ninguno nuevo.
 * Nunca «todas»: sin sucursal elegida el modo es `sin-elegir` y la persona tiene que elegir una. Sin sucursales que mostrar (sin permiso para listarlas) no hay nada: `null`.
 */
export type SucursalParaLaBarra = Readonly<{ id: string; nombre: string; activa: boolean }>;

type ModoDeLaSucursalDeLaBarra = "una" | "varias" | "sin-elegir";

type OpcionDeLaHoja = Readonly<{
  id: string;
  /** El nombre; una sucursal cerrada lleva su marca («Centro · Cerrada»). */
  etiqueta: string;
  actual: boolean;
}>;

export type SucursalDeLaBarraArmada = Readonly<{
  modo: ModoDeLaSucursalDeLaBarra;
  /** «Sucursal». */
  rotulo: string;
  /** El nombre de la sucursal con la que se trabaja; `null` si no hay ninguna elegida. */
  actual: string | null;
  /** «Elegí una sucursal»: el texto del botón sin elegir y el título de la hoja. */
  elegir: string;
  opciones: readonly OpcionDeLaHoja[];
}>;

const nombreVisible = (s: SucursalParaLaBarra, d: DiccionarioResuelto): string =>
  s.activa ? s.nombre : texto(d, "fiscal.pantalla.listado_sucursal_cerrada", { nombre: s.nombre });

/**
 * `efectiva` es la que ya resolvió el servidor (la elegida, o la única abierta que se toma sola): `""` si ninguna. Con una sola sucursal y esa elegida, es solo el nombre; con una cerrada
 * y sin elegir, igual hay que elegir (no se toma sola).
 */
export function armarLaSucursalDeLaBarra(
  elegibles: readonly SucursalParaLaBarra[],
  efectiva: string,
  d: DiccionarioResuelto = {},
): SucursalDeLaBarraArmada | null {
  if (elegibles.length === 0) return null;
  const actual = elegibles.find((s) => s.id === efectiva) ?? null;
  const modo: ModoDeLaSucursalDeLaBarra =
    actual === null ? "sin-elegir" : elegibles.length === 1 ? "una" : "varias";
  return {
    modo,
    rotulo: texto(d, "sucursal.etiqueta"),
    actual: actual === null ? null : nombreVisible(actual, d),
    elegir: texto(d, "sucursal.elegir"),
    opciones: elegibles.map((s) => ({
      id: s.id,
      etiqueta: nombreVisible(s, d),
      actual: s.id === actual?.id,
    })),
  };
}
