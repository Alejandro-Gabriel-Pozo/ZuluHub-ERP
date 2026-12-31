import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { CasosDeUsoDeCatalogo } from "../modulos/catalogo/publico";
import { err } from "../primitivas/resultado/resultado";
import { aRespuesta, aRespuestaDeExcepcion, type DependenciasDeRespuesta } from "./a-respuesta";
import { leerElPedidoDeFormaDeVenta } from "./entradas-de-forma-de-venta";
import { errorDeAlcanceDeLaFicha, traducirErrorDeCatalogo } from "./errores-de-catalogo";

/**
 * «Cómo se vende» de un producto desde la web, SOLO fracciones (dueño, 14/11/2026: fracciones y peso se construyen con la perilla `venta_por_fracciones_y_peso` apagada de base; por ahora
 * esta puerta ofrece solo las fracciones, el peso queda fuera). Vive acá, y no en `apps/web`, para probarse con la base real sin levantar Next (igual que `clase-de-producto-web.ts`).
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/forma-de-venta-web.test.ts`):
 *  - **El permiso y la perilla son del caso de uso.** Exige `productos.editar` y `productos.cambiar_precio` con alcance sobre todas las sucursales, y la perilla del plan para PONER fracciones, dentro
 *    de su transacción: acá no se decide nada. Sin perilla, sin permiso, producto de otra empresa o que no existe: el genérico «Esta acción no está permitida» (DEC-0372).
 *  - **La empresa y la persona las pone el servidor**; la unidad y el paso no viajan (siempre «Unidad»; el paso lo deriva el caso de uso de la porción más fina), así que el peso no se puede pedir.
 *  - **Repetir no duplica ni deshace.** El pedido fija un ESTADO, no alterna: el doble toque es una sola escritura y una sola entrada de auditoría (`yaEstaba`).
 *  - **Dos pedidos a la vez se ponen en fila** por la versión esperada: uno gana y el otro sale como el genérico, sin escribir.
 *  - **Todo resultado sale por el camino común** (`aRespuesta`, ADR-016, con `traducirErrorDeCatalogo`): un fallo inesperado sale sin detalle y con referencia.
 */

export type DependenciasDeFormaDeVentaWeb = Readonly<{
  casosDeUso: () => Pick<CasosDeUsoDeCatalogo, "cambiarFormaDeVenta">;
  respuesta: DependenciasDeRespuesta;
}>;

/** Lo que devuelve el cambio: el producto, su versión nueva y si ya estaba así (no se escribió nada). */
export type ResultadoDeFormaDeVenta = Readonly<{
  productoId: string;
  version: number;
  yaEstaba: boolean;
}>;

const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

/** Pone el producto con las fracciones pedidas (o «por unidad» si la lista va vacía). `crudo`: `{ productoId, versionEsperada, porciones }`. Ver las reglas arriba. */
export async function cambiarLaFormaDeVentaDelProducto(
  d: DependenciasDeFormaDeVentaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeFormaDeVenta>> {
  const pedido = leerElPedidoDeFormaDeVenta(crudo);
  if (!pedido.ok) return { ok: false, error: GENERICO };
  const { productoId, versionEsperada, porciones } = pedido.valor;
  try {
    const hecho = await d
      .casosDeUso()
      .cambiarFormaDeVenta(
        contexto,
        porciones.length === 0
          ? { productoId, versionEsperada, unidadDeVentaId: "UNIDAD", pasoMinimo: "1" }
          : { productoId, versionEsperada, unidadDeVentaId: "UNIDAD", porciones },
      );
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
