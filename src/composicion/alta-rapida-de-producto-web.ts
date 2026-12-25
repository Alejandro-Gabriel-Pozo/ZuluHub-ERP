import {
  errorDeCodigo,
  type ErrorPublico,
  type Respuesta,
} from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { seControlaStockLaClase } from "../modulos/catalogo/publico";
import { aRespuestaDeExcepcion, errorAPublico, type DependenciasDeRespuesta } from "./a-respuesta";
import {
  leerElPedidoDeAltaRapida,
  leerLasFilasDeAltaRapida,
  type PedidoDeAlta,
} from "./entradas-de-alta-rapida";
import { traducirErrorDeCatalogo } from "./errores-de-catalogo";
import type { Web } from "./web";

/**
 * El alta rápida de un producto de la cocina (DEC-PRO-011): da de alta con nombre, clase y unidad (`crearProductoRapido`, queda «Falta completar») y, si la clase lleva stock propio (materia prima y
 * reventa), lo deja controlando stock (`controlarArticulo`), que es lo que lo hace aparecer como ingrediente de una receta. La usan «Nuevo producto» dentro de la hoja de ingredientes y, fila por
 * fila, la carga rápida. Vive acá, y no en `apps/web`, para probarse con la base real sin levantar Next.
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/alta-rapida-de-producto-web.test.ts`):
 *  - **Los permisos son de los casos de uso.** Crear exige `productos.crear`; controlar, `articulos.controlar` con alcance sobre toda la empresa. Acá no se decide ninguno. Sin el segundo el producto
 *    SE CREA igual y la respuesta dice `controlado: false`: crear y controlar son dos permisos distintos y quien solo puede lo primero no debe perder el alta.
 *  - **Repetir no duplica.** La clave de creación es el `id` del producto: el mismo pedido otra vez devuelve el producto ya creado (`yaExistia`) y el control ya fijado no se vuelve a escribir ni a
 *    auditar; la misma clave con otro contenido, o dos altas a la vez con el mismo nombre, dan un solo producto y el resto el rechazo.
 *  - **Dos transacciones, un solo resultado posible a la larga.** El catálogo y el stock son módulos distintos: son dos transacciones. Si se corta entre las dos queda el producto creado y sin
 *    controlar (consistente, no a medias): repetir el mismo pedido termina el control sin duplicar nada. Nunca queda un artículo de stock sin su producto.
 *  - **Lista de permitidos de clases**: solo materia prima, elaborado y reventa; cualquier otra sale como el genérico sin escribir nada.
 *  - **Todo resultado sale por el camino común** (`aRespuesta`, ADR-016): un fallo inesperado sale sin detalle y con referencia; un rechazo de negocio del control sale como el genérico.
 */

export type DependenciasDeAltaRapidaWeb = Readonly<{
  casosDeUsoDeCatalogo: () => Pick<ReturnType<Web["casosDeUsoDeCatalogo"]>, "crearProductoRapido">;
  casosDeUsoDeStock: () => Pick<ReturnType<Web["casosDeUsoDeStock"]>, "controlarArticulo">;
  respuesta: DependenciasDeRespuesta;
}>;

/**
 * Lo que devuelve el alta: el producto, si ya existía, si quedó controlando stock (`false` también para las clases que no se controlan: el elaborado aparece solo) y si falta controlarlo
 * (`sinControlar`: la clase lleva stock y no se pudo dejar controlada, por falta de permiso o de módulo). La regla de qué clases se controlan vive acá y no en la pantalla.
 */
export type ResultadoDeAltaRapida = Readonly<{
  productoId: string;
  yaExistia: boolean;
  controlado: boolean;
  sinControlar: boolean;
}>;

const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

/** Los rechazos del control por falta de permiso, de alcance o de módulo: el producto queda creado y sin controlar. Lo demás no es «sin permiso»: es un error. */
const SIN_CONTROL: ReadonlySet<unknown> = new Set([
  "SIN_PERMISO",
  "SIN_CAPACIDAD",
  "MODULO_EN_DESARROLLO",
  "MODULO_NO_ACTIVO",
  "MODULO_EN_SOLO_LECTURA",
  "SUCURSAL_FUERA_DE_ALCANCE",
]);

function errorDelControl(error: unknown, d: DependenciasDeAltaRapidaWeb): ErrorPublico {
  return typeof error === "string" && error !== "ERROR_DE_LA_BASE_NO_TRADUCIDO"
    ? GENERICO
    : errorAPublico(error, d.respuesta);
}

/** Da de alta un producto de la cocina y, si lleva stock, lo deja controlado. Ver las reglas arriba. */
export async function darDeAltaRapidaElProducto(
  d: DependenciasDeAltaRapidaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeAltaRapida>> {
  const pedido = leerElPedidoDeAltaRapida(crudo);
  if (!pedido.ok) return { ok: false, error: GENERICO };
  return darDeAltaElProducto(d, contexto, pedido.valor);
}

/** El alta de un pedido ya leído: la usan la alta rápida y el alta desde la compra (DEC-COM-210). Una regla, un lugar. */
export async function darDeAltaElProducto(
  d: DependenciasDeAltaRapidaWeb,
  contexto: ContextoOperativo,
  pedido: PedidoDeAlta,
): Promise<Respuesta<ResultadoDeAltaRapida>> {
  // El nombre vacío tiene su texto aprobado («Falta el nombre»); cualquier otro nombre inválido es del dominio.
  if (pedido.nombre.trim() === "") {
    return {
      ok: false,
      error: errorAPublico({ codigo: "CATALOGO_FALTA_EL_NOMBRE", campo: "nombre" }, d.respuesta),
    };
  }
  try {
    const creado = await d.casosDeUsoDeCatalogo().crearProductoRapido(contexto, {
      id: pedido.claveDeCreacion,
      claseDeUso: pedido.claseDeUso,
      nombre: pedido.nombre,
      unidadBaseId: pedido.unidadBaseId,
      alicuota: pedido.alicuota,
    });
    if (!creado.ok) {
      return {
        ok: false,
        error: errorAPublico(traducirErrorDeCatalogo(creado.error), d.respuesta),
      };
    }
    const productoId = creado.valor.productoId;
    const base = { productoId, yaExistia: creado.valor.yaExistia };
    if (!seControlaStockLaClase(pedido.claseDeUso)) {
      return { ok: true, dato: { ...base, controlado: false, sinControlar: false } };
    }
    const control = await d.casosDeUsoDeStock().controlarArticulo(contexto, { productoId });
    if (control.ok) return { ok: true, dato: { ...base, controlado: true, sinControlar: false } };
    if (SIN_CONTROL.has(control.error)) {
      return { ok: true, dato: { ...base, controlado: false, sinControlar: true } };
    }
    return { ok: false, error: errorDelControl(control.error, d) };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/**
 * La carga rápida (DEC-PRO-013): da de alta cada fila con `darDeAltaRapidaElProducto`, UNA POR UNA y en el orden en que llegaron, y devuelve el resultado de cada fila en ese mismo orden. Cada fila es
 * independiente: una con error (nombre repetido, clase inválida, sin permiso…) queda con su error y las demás se guardan igual; no hay una transacción que las una (cada fila ya es atómica por
 * sí sola, ver arriba). Repetir el mismo pedido no duplica nada: cada fila lleva su clave de creación y la ya creada vuelve como `yaExistia`. Un pedido que no es una lista, vacío o con más filas
 * que el tope sale como el genérico sin escribir nada.
 */
export async function darDeAltaRapidaLasFilas(
  d: DependenciasDeAltaRapidaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<readonly Respuesta<ResultadoDeAltaRapida>[]>> {
  const filas = leerLasFilasDeAltaRapida(crudo);
  if (!filas.ok) return { ok: false, error: GENERICO };
  const resultados: Respuesta<ResultadoDeAltaRapida>[] = [];
  for (const fila of filas.valor) {
    resultados.push(await darDeAltaRapidaElProducto(d, contexto, fila));
  }
  return { ok: true, dato: resultados };
}
