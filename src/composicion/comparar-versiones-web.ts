import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { ComparacionDeVersiones, ConsultasDeStock } from "../modulos/stock/publico";
import { aRespuestaDeExcepcion, errorAPublico, type DependenciasDeRespuesta } from "./a-respuesta";
import { identificador } from "./entradas-de-facturacion-lectura";
import { traducirErrorDeReceta } from "./errores-de-recetas";

/**
 * Comparar dos versiones de la receta de la CENTRAL (receta propia por sucursal, entrega 2 de Recetas: maqueta `receta.html`, decisión 99): una lectura fina sobre `compararVersiones`. Mirar no escribe.
 * Reglas: el producto y los dos números llegan de la dirección, así que se validan acá (un id que no es identificador o un número que no es entero positivo es «no encontrado», sin decir cuál);
 * la empresa y la persona las pone el servidor; el permiso (`stock.ver`), los costos (`costos.ver`: sin él no sale ningún costo) y el módulo apagado los decide la consulta dentro de su
 * transacción; una versión que no existe, o un producto de otra empresa, es indistinguible de «no existe» (`null`). Todo rechazo sale como el genérico.
 */
export type DependenciasDeCompararVersionesWeb = Readonly<{
  consultas: () => Pick<ConsultasDeStock, "compararVersiones">;
  respuesta: DependenciasDeRespuesta;
}>;

const esNumeroDeVersion = (n: number): boolean => Number.isSafeInteger(n) && n >= 1;

export async function compararLasVersionesDeLaReceta(
  d: DependenciasDeCompararVersionesWeb,
  contexto: ContextoOperativo,
  entrada: Readonly<{ productoId: string; desde: number; hasta: number }>,
): Promise<Respuesta<ComparacionDeVersiones | null>> {
  if (
    !identificador.safeParse(entrada.productoId).success ||
    !esNumeroDeVersion(entrada.desde) ||
    !esNumeroDeVersion(entrada.hasta)
  ) {
    return { ok: true, dato: null };
  }
  try {
    const comparacion = await d.consultas().compararVersiones(contexto, entrada);
    return comparacion.ok
      ? { ok: true, dato: comparacion.valor }
      : { ok: false, error: errorAPublico(traducirErrorDeReceta(comparacion.error), d.respuesta) };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
