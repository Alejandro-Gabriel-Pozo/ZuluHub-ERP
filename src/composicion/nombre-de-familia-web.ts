import { type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { CasosDeUsoDeCatalogo } from "../modulos/catalogo/publico";
import { err } from "../primitivas/resultado/resultado";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errorAPublico,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import {
  leerElPedidoDeCrearFamilia,
  leerElPedidoDeRenombrarFamilia,
} from "./entradas-de-nombre-de-familia";
import { traducirErrorDeCatalogo } from "./errores-de-catalogo";
import { errorDeCodigo } from "../capacidades/experiencia/respuesta";

/**
 * «Nueva familia» y «Renombrar» de la web (el mismo formulario del nombre que las secciones de la carta): crear una familia de productos y cambiarle el nombre. Vive acá, y no en `apps/web`, para
 * probarse con la base real sin levantar Next (igual que `secciones-web.ts`). Nada se borra y renombrar no toca a los productos ni a los interruptores.
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/nombre-de-familia-web.test.ts`):
 *  - **El permiso es del caso de uso**: crear y renombrar exigen `productos.editar` con alcance sobre todas las sucursales, dentro de su transacción; acá no se decide ningún permiso.
 *  - **La empresa y la persona las pone el servidor**: el pedido no las trae (lista de permitidos en `entradas-de-nombre-de-familia.ts`).
 *  - **Repetir no duplica.** La clave de creación es el id de la familia (`crearFamilia` la toma como clave de idempotencia): el doble toque o el reintento con el mismo nombre es `yaExistia`, sin
 *    escribir ni auditar de nuevo; la misma clave con otro nombre rechaza (el genérico). Renombrar fija un ESTADO (el nombre): repetirlo es `yaEstaba`.
 *  - **El nombre es único por empresa sin distinguir mayúsculas**: lo garantiza el índice único de la base, así que dos altas a la vez con el mismo nombre dejan UNA y la otra recibe «Ya existe una familia con ese nombre», atado al campo.
 *    Un nombre vacío tiene su texto («Falta el nombre»); cualquier otro nombre inválido sale como el genérico.
 *  - **Renombrar compara la versión**: con una vieja rechaza sin escribir (el genérico): dos personas a la vez no se pisan.
 *  - **Todo cambio deja registro**: auditoría en la misma transacción (quién, cuándo, antes y después).
 *  - **Todo resultado sale por el camino común** (`aRespuesta`, ADR-016, con `traducirErrorDeCatalogo`): un fallo inesperado sale sin detalle y con referencia.
 */

export type DependenciasDeNombreDeFamiliaWeb = Readonly<{
  casosDeUso: () => Pick<CasosDeUsoDeCatalogo, "crearFamilia" | "editarFamilia">;
  respuesta: DependenciasDeRespuesta;
}>;

const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

const faltaElNombre = (d: DependenciasDeNombreDeFamiliaWeb): Respuesta<never> => ({
  ok: false,
  error: errorAPublico({ codigo: "CATALOGO_FALTA_EL_NOMBRE", campo: "nombre" }, d.respuesta),
});

/** Crea una familia; devuelve su id y si ya existía (la misma clave de creación otra vez). Ver las reglas arriba. */
export async function crearLaFamilia(
  d: DependenciasDeNombreDeFamiliaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ familiaId: string; yaExistia: boolean }>>> {
  const pedido = leerElPedidoDeCrearFamilia(crudo);
  if (!pedido.ok) return { ok: false, error: GENERICO };
  if (pedido.valor.nombre.trim() === "") return faltaElNombre(d);
  try {
    const creada = await d
      .casosDeUso()
      .crearFamilia(contexto, { id: pedido.valor.claveDeCreacion, nombre: pedido.valor.nombre });
    return aRespuesta(
      creada.ok ? creada : err(traducirErrorDeCatalogo(creada.error)),
      d.respuesta,
      (salida) => ({ familiaId: salida.familiaId, yaExistia: salida.yaExistia }),
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** Renombra la familia con la versión que la persona vio; repetir el mismo nombre es éxito sin escribir. Ver las reglas arriba. */
export async function renombrarLaFamilia(
  d: DependenciasDeNombreDeFamiliaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ familiaId: string; yaEstaba: boolean }>>> {
  const pedido = leerElPedidoDeRenombrarFamilia(crudo);
  if (!pedido.ok) return { ok: false, error: GENERICO };
  if (pedido.valor.nombre.trim() === "") return faltaElNombre(d);
  const { familiaId, versionEsperada, nombre } = pedido.valor;
  try {
    const editada = await d
      .casosDeUso()
      .editarFamilia(contexto, { familiaId, versionEsperada, nombre });
    return aRespuesta(
      editada.ok ? editada : err(traducirErrorDeCatalogo(editada.error)),
      d.respuesta,
      (salida) => ({ familiaId, yaEstaba: salida.yaEstaba }),
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
