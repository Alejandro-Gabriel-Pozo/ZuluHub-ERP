import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { CasosDeUsoDeCatalogo } from "../modulos/catalogo/publico";
import { err } from "../primitivas/resultado/resultado";
import { aRespuesta, aRespuestaDeExcepcion, type DependenciasDeRespuesta } from "./a-respuesta";
import { leerElPedidoDeClaseDeProducto } from "./entradas-de-clase-de-producto";
import { errorDeAlcanceDeLaFicha, traducirErrorDeCatalogo } from "./errores-de-catalogo";

/**
 * «Cambiar clase» de un producto desde la web (decisión del dueño, 11/12/2026, «Sí, aprobadas las tres»): de vendible a reventa y de reventa a vendible, desde la ficha. Vive acá, y no en
 * `apps/web`, para probarse con la base real sin levantar Next (igual que `estado-de-producto-web.ts`).
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/clase-de-producto-web.test.ts`):
 *  - **El permiso es del caso de uso.** Exige `productos.editar` (gerente y administrador) con alcance sobre todas las sucursales, dentro de su transacción: acá no se decide ningún permiso.
 *    Un producto de otra empresa es indistinguible de uno que no existe: el genérico.
 *  - **La empresa y la persona las pone el servidor**: el pedido no las trae (lista de permitidos en `entradas-de-clase-de-producto.ts`).
 *  - **Repetir no duplica ni deshace.** El pedido fija una CLASE, no alterna: el doble toque es una sola escritura y una sola entrada de auditoría (`yaEstaba`, caso de uso).
 *  - **Si algo ata al producto a su clase, no se cambia** (stock, receta, consumo de una opción, compras, producción abierta, cuenta abierta): lo decide la base dentro de la transacción y sale
 *    el genérico «Esta acción no está permitida», sin escribir ni auditar (dueño, 30/10/2026: genérico antes que uno por acción).
 *  - **Todo resultado sale por el camino común** (`aRespuesta`, ADR-016, con `traducirErrorDeCatalogo`): un fallo inesperado sale sin detalle y con referencia.
 */

export type DependenciasDeClaseDeProductoWeb = Readonly<{
  casosDeUso: () => Pick<CasosDeUsoDeCatalogo, "cambiarClaseDeProducto">;
  respuesta: DependenciasDeRespuesta;
}>;

/** Lo que devuelve el cambio: el producto, su versión nueva y si ya estaba así (no se escribió nada). */
export type ResultadoDeClaseDeProducto = Readonly<{
  productoId: string;
  version: number;
  yaEstaba: boolean;
}>;

const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

/** Pone el producto en la clase pedida. `crudo`: `{ productoId, claseNueva, versionEsperada }`. Ver las reglas arriba. */
export async function cambiarLaClaseDelProducto(
  d: DependenciasDeClaseDeProductoWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeClaseDeProducto>> {
  const pedido = leerElPedidoDeClaseDeProducto(crudo);
  if (!pedido.ok) return { ok: false, error: GENERICO };
  const { productoId, claseNueva, versionEsperada } = pedido.valor;
  try {
    const hecho = await d
      .casosDeUso()
      .cambiarClaseDeProducto(contexto, { productoId, claseNueva, versionEsperada });
    return aRespuesta(
      hecho.ok
        ? hecho
        : err(errorDeAlcanceDeLaFicha(hecho.error) ?? traducirErrorDeCatalogo(hecho.error)),
      d.respuesta,
      (salida) => ({ productoId, version: salida.version, yaEstaba: salida.yaEstaba }),
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
