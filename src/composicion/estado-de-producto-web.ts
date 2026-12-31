import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { CasosDeUsoDeCatalogo } from "../modulos/catalogo/publico";
import { err } from "../primitivas/resultado/resultado";
import { aRespuesta, aRespuestaDeExcepcion, type DependenciasDeRespuesta } from "./a-respuesta";
import { leerElPedidoDeEstadoDeProducto } from "./entradas-de-estado-de-producto";
import { errorDeAlcanceDeLaFicha, traducirErrorDeCatalogo } from "./errores-de-catalogo";

/**
 * Desactivar y reactivar un producto de la web (maqueta aprobada `productos.html`, botón del pie de la solapa «Datos»). Vive acá, y no en `apps/web`, para probarse con la base real sin levantar
 * Next (igual que `ocultar-web.ts`). Nada se borra: el producto queda, con su historia, y deja de ofrecerse en la venta y en la carta; reactivarlo lo devuelve.
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/estado-de-producto-web.test.ts`):
 *  - **El permiso es del caso de uso.** Desactivar exige `productos.desactivar` y reactivar `productos.reactivar` (gerente y administrador), con alcance sobre todas las sucursales, dentro de su
 *    transacción: acá no se decide ningún permiso. Un producto de otra empresa es indistinguible de uno que no existe: el genérico.
 *  - **La empresa y la persona las pone el servidor**: el pedido no las trae (lista de permitidos en `entradas-de-estado-de-producto.ts`).
 *  - **Repetir no duplica ni deshace.** El pedido fija un ESTADO (`activo: true|false`), no alterna: el doble toque es una sola escritura y una sola entrada de auditoría (`yaEstaba`, caso de uso).
 *    El caso de uso toma el producto con `FOR UPDATE`: dos pedidos a la vez se ponen en fila y el último estado pedido gana.
 *  - **Con existencia o con un conteo abierto, no se desactiva.** Lo decide el caso de uso (decisión del dueño, 12/11/2026): sale con su texto aprobado, sin escribir ni auditar.
 *  - **Todo cambio deja registro**: auditoría `PRODUCTO_DESACTIVADO` / `PRODUCTO_REACTIVADO` en la misma transacción (quién, cuándo, antes y después).
 *  - **Todo resultado sale por el camino común** (`aRespuesta`, ADR-016, con `traducirErrorDeCatalogo`): un fallo inesperado sale sin detalle y con referencia.
 */

export type DependenciasDeEstadoDeProductoWeb = Readonly<{
  casosDeUso: () => Pick<CasosDeUsoDeCatalogo, "desactivarProducto" | "reactivarProducto">;
  respuesta: DependenciasDeRespuesta;
}>;

/** Lo que devuelve el cambio: el producto y si ya estaba así (no se escribió nada). */
export type ResultadoDeEstadoDeProducto = Readonly<{ productoId: string; yaEstaba: boolean }>;

const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

/** Pone el producto en el estado pedido (`activo: false` lo desactiva, `true` lo reactiva). `crudo`: `{ productoId, activo }`. Ver las reglas arriba. */
export async function cambiarElEstadoDelProducto(
  d: DependenciasDeEstadoDeProductoWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeEstadoDeProducto>> {
  const pedido = leerElPedidoDeEstadoDeProducto(crudo);
  if (!pedido.ok) return { ok: false, error: GENERICO };
  const { productoId, activo } = pedido.valor;
  try {
    const casos = d.casosDeUso();
    const hecho = activo
      ? await casos.reactivarProducto(contexto, { productoId })
      : await casos.desactivarProducto(contexto, { productoId });
    return aRespuesta(
      hecho.ok
        ? hecho
        : err(errorDeAlcanceDeLaFicha(hecho.error) ?? traducirErrorDeCatalogo(hecho.error)),
      d.respuesta,
      (salida) => ({ productoId, yaEstaba: salida.yaEstaba }),
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
