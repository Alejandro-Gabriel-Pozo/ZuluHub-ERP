import {
  CODIGOS_PUBLICOS,
  errorDeCodigo,
  type ErrorPublico,
  type Respuesta,
} from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { aRespuestaDeExcepcion, errorAPublico, type DependenciasDeRespuesta } from "./a-respuesta";
import { leerElPedidoDePromocion } from "./entradas-de-promocion";
import { traducirErrorDeCatalogo } from "./errores-de-catalogo";
import type { Web } from "./web";

/**
 * «Nueva promoción» (E8-T10; maqueta aprobada por el dueño el 15/12/2026): da de alta una promoción (un combo) con su nombre, su precio y lo que lleva. Vive acá, y no en `apps/web`, para
 * probarse con la base real sin levantar Next. Lo que la pantalla LEE (secciones, platos, medidas con precio y opciones incluidas de la sucursal) lo da `cargarVentaRapida`: una regla, un lugar.
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/promociones-web.test.ts`):
 *  - **Los permisos y la perilla son del caso de uso.** `crearConjunto` exige `productos.crear` y `productos.cambiar_precio`, alcance sobre toda la empresa y la perilla `conjuntos`: acá no
 *    se decide ninguno. La empresa y la persona las pone el servidor; no viajan en el pedido.
 *  - **Repetir no duplica.** Los tres identificadores (producto, precio y versión) los genera la pantalla por intento y son la clave de idempotencia: el mismo pedido otra vez devuelve la
 *    promoción ya creada (`yaExistia`); con otro contenido, el rechazo. Dos altas a la vez con el mismo nombre dejan una sola promoción.
 *  - **Lista de permitidos.** Del pedido solo se leen las claves declaradas (`entradas-de-promocion.ts`); lo que sobra o falta es el genérico, sin escribir nada.
 *  - **Un error de negocio es el genérico** («Esta acción no está permitida», dueño, 30/10/2026: interfaz sobria), salvo el nombre repetido, que ya tiene su texto aprobado; un fallo
 *    inesperado sale sin detalle y con referencia (`aRespuesta`, ADR-016).
 */

export type DependenciasDePromocionesWeb = Readonly<{
  casosDeUsoDeCatalogo: () => Pick<ReturnType<Web["casosDeUsoDeCatalogo"]>, "crearConjunto">;
  respuesta: DependenciasDeRespuesta;
}>;

/** Lo que devuelve el alta: la promoción y si ya existía (un reintento). */
export type PromocionCreada = Readonly<{ productoId: string; yaExistia: boolean }>;

const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

/**
 * Un rechazo del contenido (un plato que no existe, una medida que no es suya, un lugar de más…) llega como objeto con un `codigo` del dominio que NO es un código público: es un error
 * de negocio y sale como el genérico, no como un fallo inesperado. Lo demás sigue el camino común (nombre repetido con su texto, sin permiso, defecto con referencia).
 */
function errorDeLaPromocion(error: unknown, d: DependenciasDePromocionesWeb): ErrorPublico {
  const traducido = traducirErrorDeCatalogo(error);
  const codigo =
    typeof traducido === "object" && traducido !== null
      ? (traducido as { codigo?: unknown }).codigo
      : undefined;
  if (typeof codigo === "string" && !Object.hasOwn(CODIGOS_PUBLICOS, codigo)) return GENERICO;
  return errorAPublico(traducido, d.respuesta);
}

/** Da de alta la promoción con el pedido de la pantalla (`crudo` es lo que manda el navegador). Ver las reglas arriba. */
export async function crearLaPromocion(
  d: DependenciasDePromocionesWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<PromocionCreada>> {
  const pedido = leerElPedidoDePromocion(crudo);
  if (!pedido.ok) return { ok: false, error: GENERICO };
  try {
    const creada = await d.casosDeUsoDeCatalogo().crearConjunto(contexto, pedido.valor);
    if (!creada.ok) {
      return { ok: false, error: errorDeLaPromocion(creada.error, d) };
    }
    return {
      ok: true,
      dato: { productoId: creada.valor.productoId, yaExistia: creada.valor.yaExistia },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
