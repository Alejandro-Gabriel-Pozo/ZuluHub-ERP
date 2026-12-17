import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { ConsultasDeCatalogo, ResultadoDeCodigoDeProducto } from "../modulos/catalogo/publico";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errorAPublico,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import { leerLasFilasDeCodigos } from "./entradas-de-codigos-de-producto";
import { traducirErrorDeCatalogo } from "./errores-de-catalogo";
import type { Web } from "./web";

/**
 * La asignación masiva de códigos de producto (17/12/2026): la pantalla que lista los productos activos SIN código y deja escribir el de cada uno de una vez. Vive acá, y no en `apps/web`, para probarse
 * con la base real sin levantar Next.
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/codigos-de-producto-web.test.ts`):
 *  - **Los permisos son de los casos de uso.** Asignar exige `productos.editar` con alcance sobre toda la empresa y listar, `productos.ver`, dentro de sus transacciones: acá no se decide ninguno.
 *  - **La empresa y la persona las pone el servidor**: el pedido no las trae (`.strict()`: una clave de más lo invalida). Una empresa nunca ve ni toca productos de otra.
 *  - **Un solo resultado por fila, en el orden en que llegaron**, y las filas buenas se guardan en una sola transacción aunque otras salgan con su motivo; repetir el pedido no escribe nada.
 *  - **Todo resultado sale por el camino común** (`aRespuesta`, ADR-016): un fallo inesperado sale sin detalle y con referencia; un rechazo de negocio, como el genérico.
 */

export type DependenciasDeCodigosDeProductoWeb = Readonly<{
  casosDeUsoDeCatalogo: () => Pick<
    ReturnType<Web["casosDeUsoDeCatalogo"]>,
    "asignarCodigosDeProducto"
  >;
  consultas: () => Pick<ConsultasDeCatalogo, "listarProductos">;
  respuesta: DependenciasDeRespuesta;
}>;

const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

/** Un producto activo sin código, para la pantalla: solo el id y el nombre. */
export type ProductoSinCodigo = Readonly<{ id: string; nombre: string }>;

/**
 * Los productos activos sin código, en el orden de la lista (hasta una página de 50; al guardar, los guardados salen y la lista releída trae los que siguen). Es una LECTURA (`productos.ver`): no
 * escribe ni audita. Lista blanca: id y nombre.
 */
export async function listarProductosSinCodigo(
  d: DependenciasDeCodigosDeProductoWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly ProductoSinCodigo[]>> {
  try {
    return aRespuesta(
      await d.consultas().listarProductos(contexto, { activo: true, sinCodigo: true }),
      d.respuesta,
      (pagina) => pagina.productos.map((p) => ({ id: p.id, nombre: p.nombre })),
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** Asigna los códigos del lote y devuelve el resultado de cada fila, en el orden en que llegaron. Un pedido que no es una lista de 1 a `MAXIMO_DE_CODIGOS_POR_LOTE` pares sale como el genérico. */
export async function asignarCodigosDeProductoWeb(
  d: DependenciasDeCodigosDeProductoWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<readonly ResultadoDeCodigoDeProducto[]>> {
  const filas = leerLasFilasDeCodigos(crudo);
  if (!filas.ok) return { ok: false, error: GENERICO };
  try {
    const resultado = await d.casosDeUsoDeCatalogo().asignarCodigosDeProducto(contexto, {
      filas: filas.valor,
    });
    if (!resultado.ok) {
      return {
        ok: false,
        error: errorAPublico(traducirErrorDeCatalogo(resultado.error), d.respuesta),
      };
    }
    return { ok: true, dato: resultado.valor.resultados };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
