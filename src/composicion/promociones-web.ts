import {
  CODIGOS_PUBLICOS,
  errorDeCodigo,
  type ErrorPublico,
  type Respuesta,
} from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { aRespuestaDeExcepcion, errorAPublico, type DependenciasDeRespuesta } from "./a-respuesta";
import { errorDeContenidoDePromocion } from "./errores-de-promocion";
import { leerElPedidoDeEstadoDePromocion } from "./entradas-de-estado-de-promocion";
import { leerElPedidoDeGuardarPromocion, leerElPedidoDePromocion } from "./entradas-de-promocion";
import { traducirErrorDeCatalogo } from "./errores-de-catalogo";
import type {
  EntradaDeCrearConjunto,
  PromocionDeLaLista,
  PromocionParaVer,
} from "../modulos/catalogo/publico";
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
 *  - **Un error de negocio es el genérico** («Esta acción no está permitida», dueño, 30/10/2026: interfaz sobria), salvo el nombre repetido, que ya tiene su texto aprobado, y el contenido de un lugar o plato (DEC-CAT-064: dice cuál, con posiciones); un fallo
 *    inesperado sale sin detalle y con referencia (`aRespuesta`, ADR-016).
 */

export type DependenciasDePromocionesWeb = Readonly<{
  casosDeUsoDeCatalogo: () => Pick<
    ReturnType<Web["casosDeUsoDeCatalogo"]>,
    "crearConjunto" | "guardarConjunto" | "pausarConjunto" | "reactivarConjunto"
  >;
  consultasDeCatalogo: () => Pick<
    ReturnType<Web["consultasDeCatalogo"]>,
    "listarPromociones" | "verPromocion"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

/** Lo que devuelve el alta: la promoción y si ya existía (un reintento). */
export type PromocionCreada = Readonly<{ productoId: string; yaExistia: boolean }>;

const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

/**
 * Un rechazo del contenido (un plato que no existe, una medida que no es suya, un lugar de más…) llega como objeto con un `codigo` del dominio que NO es un código público: el de un lugar o plato del
 * pedido sale con su posición (`errores-de-promocion.ts`); el resto es un error de negocio y sale como el genérico, no como un fallo inesperado. Lo demás sigue el camino común (nombre repetido con su texto, sin permiso, defecto con referencia).
 */
function errorDeLaPromocion(
  error: unknown,
  d: DependenciasDePromocionesWeb,
  componentes: EntradaDeCrearConjunto["componentes"] = [],
): ErrorPublico {
  // Un rechazo de un lugar o de un plato del pedido dice cuál (solo posiciones); lo demás sigue el camino común.
  const delLugar = errorDeContenidoDePromocion(error, componentes);
  if (delLugar !== null) return errorAPublico(delLugar, d.respuesta);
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
      return { ok: false, error: errorDeLaPromocion(creada.error, d, pedido.valor.componentes) };
    }
    return {
      ok: true,
      dato: { productoId: creada.valor.productoId, yaExistia: creada.valor.yaExistia },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** Una promoción tal como la dibuja la lista: su id, nombre, estado, precio (texto decimal) y cuántos lugares lleva. Nada más. */
export type PromocionParaLaLista = PromocionDeLaLista;

/** Cuántas páginas de 100 se juntan para la lista: más que eso no se arma una lista que parezca completa (el genérico). */
const PAGINAS_DE_LA_LISTA = 5;

/** Todas las promociones de la empresa (activas o no, por nombre), juntando páginas de la consulta (`productos.ver`). Es una LECTURA: no escribe ni audita. */
export async function verLasPromociones(
  d: DependenciasDePromocionesWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly PromocionDeLaLista[]>> {
  try {
    const todas: PromocionDeLaLista[] = [];
    let despuesDe: Readonly<{ nombreClave: string; id: string }> | undefined;
    for (let pagina = 0; pagina < PAGINAS_DE_LA_LISTA; pagina += 1) {
      const leida = await d.consultasDeCatalogo().listarPromociones(contexto, {
        limite: 100,
        despuesDe,
      });
      if (!leida.ok) {
        return {
          ok: false,
          error: errorAPublico(traducirErrorDeCatalogo(leida.error), d.respuesta),
        };
      }
      for (const p of leida.valor.promociones) {
        todas.push({
          id: p.id,
          nombre: p.nombre,
          activa: p.activa,
          precio: p.precio,
          lugares: p.lugares,
        });
      }
      if (leida.valor.siguiente === null) return { ok: true, dato: todas };
      despuesDe = leida.valor.siguiente;
    }
    return { ok: false, error: GENERICO };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** Lo que devuelve el cambio: la promoción y si ya estaba así (no se escribió nada). */
export type ResultadoDeEstadoDePromocion = Readonly<{ promocionId: string; yaEstaba: boolean }>;

/** Pone la promoción en el estado pedido (`activa: false` la desactiva, `true` la reactiva). `crudo`: `{ promocionId, activa }`. Repetirlo no escribe ni audita de nuevo (`yaEstaba`). */
export async function cambiarElEstadoDeLaPromocion(
  d: DependenciasDePromocionesWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeEstadoDePromocion>> {
  const pedido = leerElPedidoDeEstadoDePromocion(crudo);
  if (!pedido.ok) return { ok: false, error: GENERICO };
  const { promocionId, activa } = pedido.valor;
  try {
    const casos = d.casosDeUsoDeCatalogo();
    const hecho = await (activa ? casos.reactivarConjunto : casos.pausarConjunto)(contexto, {
      productoId: promocionId,
    });
    if (!hecho.ok) {
      return { ok: false, error: errorDeLaPromocion(hecho.error, d) };
    }
    return { ok: true, dato: { promocionId, yaEstaba: hecho.valor.yaEstaba } };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** Una promoción con su versión vigente, como la pide «Editar»: la misma forma que entrega la consulta (campo por campo, nada de más). */
export type PromocionParaEditar = PromocionParaVer;

/** La promoción con su contenido vigente y el número de esa versión (`productos.ver`). Es una LECTURA. Una que no existe, o de otra empresa, es indistinguible: el genérico. */
export async function verLaPromocion(
  d: DependenciasDePromocionesWeb,
  contexto: ContextoOperativo,
  promocionId: string,
): Promise<Respuesta<PromocionParaEditar>> {
  try {
    const vista = await d.consultasDeCatalogo().verPromocion(contexto, { productoId: promocionId });
    if (!vista.ok) {
      return { ok: false, error: errorAPublico(traducirErrorDeCatalogo(vista.error), d.respuesta) };
    }
    const p = vista.valor;
    return {
      ok: true,
      dato: {
        id: p.id,
        nombre: p.nombre,
        activa: p.activa,
        precio: p.precio,
        precioId: p.precioId,
        versionId: p.versionId,
        version: p.version,
        lugares: p.lugares,
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** Lo que devuelve «Editar»: la promoción, el número de la versión que quedó y si ya estaba así (un reintento: no se escribió nada). */
export type PromocionGuardada = Readonly<{
  promocionId: string;
  version: number;
  yaExistia: boolean;
}>;

/**
 * Guarda una versión nueva del contenido de una promoción (`productos.editar` y la perilla `conjuntos`, del caso de uso). `crudo`: `{ promocionId, versionId, versionEsperada, componentes }`. El
 * control de versión es del caso de uso: si otra persona guardó antes, sale «Otra persona guardó esta promoción antes» y no se escribe nada. Repetir el mismo contenido no crea otra versión
 * (`yaExistia`). Un rechazo del contenido dice qué lugar o plato falla, igual que el alta.
 */
export async function guardarLaPromocion(
  d: DependenciasDePromocionesWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<PromocionGuardada>> {
  const pedido = leerElPedidoDeGuardarPromocion(crudo);
  if (!pedido.ok) return { ok: false, error: GENERICO };
  try {
    const hecho = await d.casosDeUsoDeCatalogo().guardarConjunto(contexto, pedido.valor);
    if (!hecho.ok) {
      return { ok: false, error: errorDeLaPromocion(hecho.error, d, pedido.valor.componentes) };
    }
    return {
      ok: true,
      dato: {
        promocionId: pedido.valor.productoId,
        version: hecho.valor.version,
        yaExistia: hecho.valor.yaExistia,
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** Lo que se ofrece para armar una promoción: un servicio (0426) no entra en una; el servidor vuelve a rechazarlo al guardar. */
export const sinServicios = <P extends Readonly<{ esServicio?: true }>>(
  productos: readonly P[],
): P[] => productos.filter((p) => p.esServicio !== true);

/** Las secciones que tienen algún servicio, para avisarlo al marcarlas enteras. */
export const seccionesConServicios = (
  productos: readonly Readonly<{ seccionId: string | null; esServicio?: true }>[],
): string[] => [
  ...new Set(
    productos.flatMap((p) => (p.esServicio === true && p.seccionId !== null ? [p.seccionId] : [])),
  ),
];
