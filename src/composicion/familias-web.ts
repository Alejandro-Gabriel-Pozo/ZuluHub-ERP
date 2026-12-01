import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { CasosDeUsoDeCatalogo, ConsultasDeCatalogo } from "../modulos/catalogo/publico";
import { err } from "../primitivas/resultado/resultado";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errorAPublico,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import { leerElPedidoDeEstadoDeFamilia } from "./entradas-de-familias";
import { traducirErrorDeCatalogo } from "./errores-de-catalogo";

/**
 * La lista de familias de productos de la web (maqueta aprobada `familias.html`, vista «Lista») y el cambio de su estado: ver las familias de la empresa, con su estado y cuántos productos tiene
 * cada una, y desactivarlas o reactivarlas. Vive acá, y no en `apps/web`, para probarse con la base real sin levantar Next (igual que `secciones-web.ts`). Nada se borra: desactivar una familia no
 * toca a sus productos ni los saca de ella.
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/familias-web.test.ts`):
 *  - **El permiso es del caso de uso y de la consulta.** Ver exige `productos.ver` (los tres roles) y cambiar el estado `productos.editar` con alcance sobre todas las sucursales (gerente y
 *    administrador), dentro de su transacción: acá no se decide ningún permiso. Una familia de otra empresa es indistinguible de una que no existe: el genérico.
 *  - **La empresa y la persona las pone el servidor**: el pedido no las trae (lista de permitidos en `entradas-de-familias.ts`).
 *  - **Repetir no duplica ni deshace.** El pedido fija un ESTADO (`activa: true|false`), no alterna: el doble toque es una sola escritura y una sola entrada de auditoría (`yaEstaba`). Una
 *    versión vieja con otro estado rechaza (el genérico) sin escribir: dos personas a la vez no se pisan, y el caso de uso toma la familia con `FOR UPDATE`.
 *  - **Todo cambio deja registro**: auditoría en la misma transacción (quién, cuándo, antes y después).
 *  - **Nada de más sale.** Lista blanca campo por campo: el id, el nombre, el estado, la versión y la cantidad de productos.
 *  - **Todo resultado sale por el camino común** (`aRespuesta`, ADR-016, con `traducirErrorDeCatalogo`): un fallo inesperado sale sin detalle y con referencia.
 */

export type DependenciasDeFamiliasWeb = Readonly<{
  casosDeUso: () => Pick<CasosDeUsoDeCatalogo, "editarFamilia">;
  consultas: () => Pick<ConsultasDeCatalogo, "listarFamilias">;
  respuesta: DependenciasDeRespuesta;
}>;

/** Una familia tal como la dibuja la lista: su id, su nombre, si está activa, la versión que se vio y cuántos productos tiene hoy. Nada más. */
export type FamiliaParaLaLista = Readonly<{
  id: string;
  nombre: string;
  activa: boolean;
  version: number;
  miembros: number;
}>;

const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

const conError = (error: unknown, d: DependenciasDeFamiliasWeb): Respuesta<never> => ({
  ok: false,
  error: errorAPublico(traducirErrorDeCatalogo(error), d.respuesta),
});

/** Todas las familias de la empresa, activas o no, por nombre (`productos.ver`). Es una LECTURA: no escribe ni audita. */
export async function verLasFamilias(
  d: DependenciasDeFamiliasWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly FamiliaParaLaLista[]>> {
  try {
    const lista = await d.consultas().listarFamilias(contexto);
    if (!lista.ok) return conError(lista.error, d);
    return {
      ok: true,
      dato: lista.valor.map((f) => ({
        id: f.id,
        nombre: f.nombre,
        activa: f.activa,
        version: f.version,
        miembros: f.miembros,
      })),
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** Lo que devuelve el cambio: la familia y si ya estaba así (no se escribió nada). */
export type ResultadoDeEstadoDeFamilia = Readonly<{ familiaId: string; yaEstaba: boolean }>;

/** Pone la familia en el estado pedido (`activa: false` la desactiva, `true` la reactiva). `crudo`: `{ familiaId, versionEsperada, activa }`. Ver las reglas arriba. */
export async function cambiarElEstadoDeLaFamilia(
  d: DependenciasDeFamiliasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeEstadoDeFamilia>> {
  const pedido = leerElPedidoDeEstadoDeFamilia(crudo);
  if (!pedido.ok) return { ok: false, error: GENERICO };
  const { familiaId, versionEsperada, activa } = pedido.valor;
  try {
    const hecho = await d
      .casosDeUso()
      .editarFamilia(contexto, { familiaId, versionEsperada, activa });
    return aRespuesta(
      hecho.ok ? hecho : err(traducirErrorDeCatalogo(hecho.error)),
      d.respuesta,
      (salida) => ({ familiaId, yaEstaba: salida.yaEstaba }),
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
