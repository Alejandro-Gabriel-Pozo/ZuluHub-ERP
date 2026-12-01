import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { RUTAS_DE_CUENTA } from "../sesion/rutas-de-cuenta";

/**
 * El modelo de «Sucursales»: de lo que entrega el servidor a lo que dibuja la pantalla, con todo el texto ya resuelto. Puro: sin React ni servidor. La lista muestra las sucursales activas y, después, las desactivadas (con «Desactivado»), cada una con su botón si quien mira puede.
 * «Nueva sucursal», «Desactivar» y «Reactivar» se ofrecen solo a quien puede (la oferta la calcula el servidor); lo que decide de verdad es el caso de uso al enviar. Los textos son los ya aprobados de Caja (`caja.accion.desactivar`,
 * `caja.accion.reactivar`, `caja.estado.desactivado`): sin texto nuevo.
 */

/** Lo que entrega el servidor (`src/composicion/sucursales-web.ts`, que la interfaz no importa: las apps entran por `apps/web/servidor`). */
export type SucursalParaLaPantalla = Readonly<{ id: string; nombre: string; activa: boolean }>;

/** Qué ofrece el servidor a quien mira (`src/../servidor/sucursales.ts`). */
export type OfertasDeLaLista = Readonly<{
  crear: boolean;
  desactivar: boolean;
  reactivar: boolean;
}>;

export type CambioDeEstadoDeFila = "DESACTIVAR" | "REACTIVAR";

export type ListaDeSucursalesArmada = Readonly<{
  /** «Nueva sucursal»: `null` si quien mira no puede crear (no se dibuja). */
  nuevo: Readonly<{ texto: string; href: string }> | null;
  filas: readonly FilaDeSucursalArmada[];
}>;

type FilaDeSucursalArmada = Readonly<{
  id: string;
  nombre: string;
  /** «Desactivado» en las desactivadas; `null` en las activas. */
  estado: string | null;
  /** El botón de la fila: `null` si quien mira no puede. */
  accion: Readonly<{ cambio: CambioDeEstadoDeFila; texto: string }> | null;
}>;

/** La lista: primero las activas y después las desactivadas, cada grupo en el orden del servidor (nombre). */
export function armarLaListaDeSucursales(
  sucursales: readonly SucursalParaLaPantalla[],
  diccionario: DiccionarioResuelto,
  ofertas: OfertasDeLaLista,
): ListaDeSucursalesArmada {
  const fila = (s: SucursalParaLaPantalla): FilaDeSucursalArmada => ({
    id: s.id,
    nombre: s.nombre,
    estado: s.activa ? null : texto(diccionario, "caja.estado.desactivado"),
    accion: armarLaAccion(s.activa, diccionario, ofertas),
  });
  return {
    nuevo: ofertas.crear
      ? { texto: texto(diccionario, "sucursales.lista.nueva"), href: RUTAS_DE_CUENTA.nuevaSucursal }
      : null,
    filas: [...sucursales.filter((s) => s.activa), ...sucursales.filter((s) => !s.activa)].map(
      fila,
    ),
  };
}

function armarLaAccion(
  activa: boolean,
  diccionario: DiccionarioResuelto,
  ofertas: OfertasDeLaLista,
): FilaDeSucursalArmada["accion"] {
  if (activa) {
    return ofertas.desactivar
      ? { cambio: "DESACTIVAR", texto: texto(diccionario, "caja.accion.desactivar") }
      : null;
  }
  return ofertas.reactivar
    ? { cambio: "REACTIVAR", texto: texto(diccionario, "caja.accion.reactivar") }
    : null;
}

export type FormularioDeAltaDeSucursalArmado = Readonly<{
  nombre: string;
  guardar: string;
  cancelar: string;
}>;

/** El formulario de «Nueva sucursal»: solo el nombre. Los textos son los ya aprobados de «Nombre», «Guardar» y «Cancelar». */
export function armarElFormularioDeAltaDeSucursal(
  diccionario: DiccionarioResuelto,
): FormularioDeAltaDeSucursalArmado {
  return {
    nombre: texto(diccionario, "caja.campo.nombre"),
    guardar: texto(diccionario, "caja.accion.guardar"),
    cancelar: texto(diccionario, "caja.accion.cancelar"),
  };
}
