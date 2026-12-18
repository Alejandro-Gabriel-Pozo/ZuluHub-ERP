import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { FILTROS_POR_DEFECTO, RUTA_DEL_LISTADO } from "./filtros-del-listado";
import {
  armarElListado,
  type ListadoArmado,
  type PaginaParaMostrar,
  type ResumenParaMostrar,
} from "./modelo-del-listado";

/**
 * El modelo de vista de «los comprobantes de un cliente»: el mismo listado que el de una sucursal (mismas columnas, estados, formato y texto de lista vacía: lo arma
 * `armarElListado`) más la sucursal de cada fila, que acá se juntan varias. Puro: sin React ni servidor. No agrega ningún texto: reutiliza los del listado.
 * Previene: dos listados que se desfasan en cómo muestran un mismo comprobante. Chequeo: `test/web/comprobantes-de-un-cliente-modelo.test.ts`.
 */

/** Lo que el listado de un cliente necesita de la consulta: el resumen del listado por sucursal más el nombre de la sucursal. */
export type ResumenDeClienteParaMostrar = ResumenParaMostrar &
  Readonly<{ sucursal: Readonly<{ nombre: string }> }>;

export type PaginaDeClienteParaMostrar = Readonly<{
  items: readonly ResumenDeClienteParaMostrar[];
  siguiente: string | null;
}>;

/** La pantalla: cuelga del listado de comprobantes. El cliente viaja en la dirección (su id es un uuid que sale de su ficha, nunca de un texto libre). */
export const RUTA_DE_LOS_COMPROBANTES_DE_UN_CLIENTE = `${RUTA_DEL_LISTADO}/por-cliente`;

/** La dirección de la pantalla, con la clave de la página si la hay. */
export function direccionDeLosComprobantesDeUnCliente(
  clienteId: string,
  despuesDe: string | null,
): string {
  const pares: Record<string, string> = { cliente: clienteId };
  if (despuesDe !== null) pares["despues"] = despuesDe;
  return `${RUTA_DE_LOS_COMPROBANTES_DE_UN_CLIENTE}?${new URLSearchParams(pares).toString()}`;
}

export function armarElListadoDeUnCliente(
  pagina: PaginaDeClienteParaMostrar,
  clienteId: string,
  d: DiccionarioResuelto = {},
): ListadoArmado {
  const base = armarElListado(
    { items: pagina.items, siguiente: pagina.siguiente } satisfies PaginaParaMostrar,
    FILTROS_POR_DEFECTO,
    d,
  );
  return {
    ...base,
    filas: base.filas.map((fila, i) => ({
      ...fila,
      sucursal: pagina.items[i]?.sucursal.nombre ?? "",
    })),
    siguiente:
      pagina.siguiente === null
        ? null
        : {
            href: direccionDeLosComprobantesDeUnCliente(clienteId, pagina.siguiente),
            texto: texto(d, "fiscal.pantalla.listado_pagina_siguiente"),
          },
    columnas: { ...base.columnas, sucursal: texto(d, "fiscal.pantalla.listado_rotulo_sucursal") },
  };
}
