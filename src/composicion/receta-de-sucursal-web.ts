import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { ConsultasDeStock, RecetaDeSucursal } from "../modulos/stock/publico";
import { aRespuestaDeExcepcion, errorAPublico, type DependenciasDeRespuesta } from "./a-respuesta";
import { identificador } from "./entradas-de-facturacion-lectura";
import { traducirErrorDeReceta } from "./errores-de-recetas";

/**
 * La receta tal como rige en una SUCURSAL (receta propia por sucursal, CYN 74): una lectura fina sobre `recetaDeSucursal`. La sucursal la pone el servidor (la elegida y validada contra el
 * alcance de la persona), nunca el navegador; un producto o una sucursal que no existen, son de otra empresa, están mal escritos o fuera del alcance son indistinguibles (`null`).
 * Leer no escribe. El permiso (`stock.ver`), los costos (`costos.ver`) y el módulo apagado los decide la consulta dentro de su transacción.
 */
export type DependenciasDeRecetaDeSucursalWeb = Readonly<{
  consultas: () => Pick<ConsultasDeStock, "recetaDeSucursal">;
  respuesta: DependenciasDeRespuesta;
}>;

export async function verLaRecetaDeLaSucursal(
  d: DependenciasDeRecetaDeSucursalWeb,
  contexto: ContextoOperativo,
  entrada: Readonly<{ productoId: string; sucursalId: string }>,
): Promise<Respuesta<RecetaDeSucursal | null>> {
  if (
    !identificador.safeParse(entrada.productoId).success ||
    !identificador.safeParse(entrada.sucursalId).success
  ) {
    return { ok: true, dato: null };
  }
  try {
    const receta = await d.consultas().recetaDeSucursal(contexto, entrada);
    return receta.ok
      ? { ok: true, dato: receta.valor }
      : { ok: false, error: errorAPublico(traducirErrorDeReceta(receta.error), d.respuesta) };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
