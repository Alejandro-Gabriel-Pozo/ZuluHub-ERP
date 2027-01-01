import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import {
  RUTA_DE_ARMADOS,
  RUTA_DE_CAMAS,
  RUTA_DE_CORTESIAS,
  RUTA_DE_CUENTAS_ABIERTAS,
  RUTA_DE_HABITACIONES,
  RUTA_DE_SIN_PRECIO,
  RUTA_DE_TARIFAS,
  RUTA_DE_TIPOS_DE_HABITACION,
} from "./rutas-de-reservas";

/** Las pestañas de Reservas: el rótulo de la barra y las pantallas a las que se puede ir (la actual siempre figura). */
export type PestanasArmadas = Readonly<{
  etiqueta: string;
  items: readonly Readonly<{ href: string; texto: string; actual: boolean }>[];
}>;

/**
 * Las pestañas «Tipos de habitación», «Habitaciones», «Armados» y «Camas» que se ven en las pantallas de Reservas. Cada una sale solo si la persona puede ver esa pantalla (`puedeVer`, la ayuda del servidor:
 * decide el guard de la página); la actual siempre. Con una sola pestaña no se dibuja nada (`null`: no hay adónde cambiar). Los textos son los ya aprobados de los títulos y del grupo del menú.
 */
export function armarLasPestanas(
  actual:
    | "tipos"
    | "habitaciones"
    | "armados"
    | "camas"
    | "tarifas"
    | "cortesias"
    | "sinPrecio"
    | "cuentasAbiertas",
  puedeVer: Readonly<{
    tipos: boolean;
    habitaciones: boolean;
    armados: boolean;
    camas: boolean;
    tarifas: boolean;
    cortesias: boolean;
    sinPrecio: boolean;
    cuentasAbiertas: boolean;
  }>,
  d: DiccionarioResuelto = {},
): PestanasArmadas | null {
  const items = [
    {
      href: RUTA_DE_TIPOS_DE_HABITACION,
      texto: texto(d, "reservas.tipos.titulo"),
      actual: actual === "tipos",
      visible: actual === "tipos" || puedeVer.tipos === true,
    },
    {
      href: RUTA_DE_HABITACIONES,
      texto: texto(d, "reservas.habitaciones.titulo"),
      actual: actual === "habitaciones",
      visible: actual === "habitaciones" || puedeVer.habitaciones === true,
    },
    {
      href: RUTA_DE_ARMADOS,
      texto: texto(d, "reservas.armados.titulo"),
      actual: actual === "armados",
      visible: actual === "armados" || puedeVer.armados === true,
    },
    {
      href: RUTA_DE_CAMAS,
      texto: texto(d, "reservas.camas.titulo"),
      actual: actual === "camas",
      visible: actual === "camas" || puedeVer.camas === true,
    },
    {
      href: RUTA_DE_TARIFAS,
      texto: texto(d, "reservas.tarifas.titulo"),
      actual: actual === "tarifas",
      visible: actual === "tarifas" || puedeVer.tarifas === true,
    },
    {
      href: RUTA_DE_CORTESIAS,
      texto: texto(d, "cierre.control.cortesias"),
      actual: actual === "cortesias",
      visible: actual === "cortesias" || puedeVer.cortesias === true,
    },
    {
      href: RUTA_DE_SIN_PRECIO,
      texto: texto(d, "catalogo.precio.sin_precio"),
      actual: actual === "sinPrecio",
      visible: actual === "sinPrecio" || puedeVer.sinPrecio === true,
    },
    {
      href: RUTA_DE_CUENTAS_ABIERTAS,
      texto: texto(d, "reservas.cuentas_abiertas.titulo"),
      actual: actual === "cuentasAbiertas",
      visible: actual === "cuentasAbiertas" || puedeVer.cuentasAbiertas === true,
    },
  ]
    .filter((i) => i.visible)
    .map(({ href, texto: rotulo, actual: esActual }) => ({
      href,
      texto: rotulo,
      actual: esActual,
    }));
  return items.length < 2 ? null : { etiqueta: texto(d, "reservas.menu.area"), items };
}
