import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { Web } from "./web";

/**
 * Los avisos de «sin artículo ni receta» (DEC-STK-026; respuesta del dueño del 17/12/2026: se avisa al cargar la opción y al vender, y la venta no se frena). Los dos son LECTURAS: no escriben, no frenan el
 * guardado ni la venta y no cambian qué se descuenta.
 *  - **Al vender**: suma al resultado del cobro los nombres de los insumos que la venta llevó sin artículo ni receta. Solo para una venta nueva (`yaExistia: false`): repetir el cobro no vuelve a
 *    avisar. Quién lo ve lo decide la consulta de stock (una sola línea en `declaraciones.ts`; `stock.ver_cobertura_de_consumo`: gerente y administrador, DEC-STK-027); sin permiso, o si leerlo falla, la venta sale tal cual.
 *  - **Al cargar**: de los insumos que se acaban de guardar, cuáles no tienen hoy artículo ni receta vigente (la central: supuesto), con el nombre que ya tenía la pantalla.
 */

export type DependenciasDelAvisoDeCobertura = Readonly<{
  consultas: () => Pick<ReturnType<Web["consultasDeStock"]>, "coberturaDeUnaVenta">;
  noDescontado: () => Pick<
    ReturnType<Web["consultaDeStockNoDescontado"]>,
    "stockNoDescontadoDeUnaVenta"
  >;
}>;

/** Lo que suma el aviso a la venta cobrada: los nombres de los insumos que no descontaron; ausente si no hay nada o no corresponde. */
export type AvisoDeCoberturaParaLaPantalla = Readonly<{
  consumoSinCobertura?: readonly string[];
  /** Lo vendido que no descontó por falta de depósito o receta mal cargada (dueño, 29/12/2026: «Avisa y cobra»). */
  stockNoDescontado?: readonly string[];
}>;

export async function conAvisoDeCobertura<
  V extends Readonly<{ ejemplarId: string; yaExistia: boolean }>,
>(
  d: DependenciasDelAvisoDeCobertura,
  contexto: ContextoOperativo,
  respuesta: Respuesta<V>,
): Promise<Respuesta<V & AvisoDeCoberturaParaLaPantalla>> {
  if (!respuesta.ok || respuesta.dato.yaExistia) return respuesta;
  const ejemplarId = respuesta.dato.ejemplarId;
  // Un fallo al leer (de la base, de la red o sin permiso) nunca toca la venta: se queda sin ese aviso, y el otro sale igual.
  const [deCobertura, deNoDescontado] = await Promise.all([
    Promise.resolve()
      .then(() => d.consultas().coberturaDeUnaVenta(contexto, { ejemplarId }))
      .catch(() => null),
    Promise.resolve()
      .then(() => d.noDescontado().stockNoDescontadoDeUnaVenta(contexto, { ejemplarId }))
      .catch(() => null),
  ]);
  const sinCobertura = [
    ...new Set(
      deCobertura?.ok === true
        ? deCobertura.valor.flatMap((i) => (i.nombre === null || i.nombre === "" ? [] : [i.nombre]))
        : [],
    ),
  ];
  const noDescontado = deNoDescontado?.ok === true ? deNoDescontado.valor : [];
  if (sinCobertura.length === 0 && noDescontado.length === 0) return respuesta;
  return {
    ok: true,
    dato: {
      ...respuesta.dato,
      ...(sinCobertura.length === 0 ? {} : { consumoSinCobertura: sinCobertura }),
      ...(noDescontado.length === 0 ? {} : { stockNoDescontado: noDescontado }),
    },
  };
}

export type DependenciasDelAvisoAlCargar = Readonly<{
  consultas: () => Pick<ReturnType<Web["consultasDeStock"]>, "coberturaDeInsumos">;
}>;

/**
 * Los nombres de los insumos recién guardados que no tienen artículo ni receta. `nombres` es lo que la pantalla ya conoce (id → nombre); un insumo sin nombre conocido no se nombra. Vacío si
 * no hay nada que avisar, si quien guarda no puede leerlo o si leerlo falla: el guardado ya está hecho y no se toca.
 */
export async function insumosSinCoberturaAlCargar(
  d: DependenciasDelAvisoAlCargar,
  contexto: ContextoOperativo,
  insumoIds: readonly string[],
  nombres: ReadonlyMap<string, string>,
): Promise<readonly string[]> {
  const leidos = await Promise.resolve()
    .then(() => d.consultas().coberturaDeInsumos(contexto, { productoIds: insumoIds }))
    .catch(() => null);
  if (leidos === null || !leidos.ok) return [];
  return [...new Set(leidos.valor.flatMap((id) => nombres.get(id) ?? []))];
}
