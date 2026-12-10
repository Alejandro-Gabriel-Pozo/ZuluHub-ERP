/** Lo que muestra la lista como precio: el de la empresa, «Según tamaño» (con variante) o «Sin precio» (precio abierto). `null`: no se vende. */
export type PrecioDeLista =
  | Readonly<{ tipo: "EMPRESA"; precio: string }>
  | Readonly<{ tipo: "SEGUN_TAMANO" }>
  | Readonly<{ tipo: "SIN_PRECIO" }>
  | null;

/**
 * La regla de «Sin precio», UNA sola vez (hallazgo H3, «Lo que falta» de Inicio): un producto que se vende y no tiene un grupo de variantes activo muestra «Sin precio» si no tiene precio vigente de la empresa (fila ausente o con precio nulo: la misma idea de `filaConPrecio`, escrita acá porque una consulta no importa el dominio, ADR-005). La usa la lista de Productos (`consultas.ts`) y la pregunta «¿hay productos sin precio?» de Inicio, que la repite en SQL (`hayVendiblesSinPrecio` del repositorio de productos); `test/integracion/catalogo-hay-sin-precio.test.ts`
 * comprueba que las dos coinciden.
 */
export function precioDeListaDe(
  producto: Readonly<{ seVende: boolean }>,
  tieneVarianteActiva: boolean,
  fila: Readonly<{ precio: string | null }> | null,
): PrecioDeLista {
  if (!producto.seVende) return null;
  if (tieneVarianteActiva) return { tipo: "SEGUN_TAMANO" };
  return fila !== null && fila.precio !== null
    ? { tipo: "EMPRESA", precio: fila.precio }
    : { tipo: "SIN_PRECIO" };
}
