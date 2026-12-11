import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { FormaDeLaFamiliaEnLaCarta } from "../capacidades/experiencia/vidriera/formas-de-familia";
import type { ContextoOperativo } from "../contexto/contexto";
import type { CasosDeUsoDeCatalogo, ConsultasDeCatalogo } from "../modulos/catalogo/publico";
import { err } from "../primitivas/resultado/resultado";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errorAPublico,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import { identificador } from "./entradas-de-facturacion";
import {
  leerElPedidoDeLosInterruptores,
  leerElPedidoDelNombreEnLaFamilia,
  leerElPedidoDeUnMiembro,
  leerLaBusquedaDeCandidatosDeFamilia,
} from "./entradas-de-miembros-de-familia";
import { codificarLaPagina, leerLaPagina } from "./entradas-de-productos";
import { traducirErrorDeCatalogo } from "./errores-de-catalogo";

/**
 * La ficha de una familia de productos de la web (maqueta aprobada `familias.html`, vista «Ficha»): ver la familia con sus productos, cambiar sus interruptores «Agrupar en la carta» y «Agrupar
 * en el POS», agregar un producto y quitarlo. Vive acá, y no en `apps/web`, para probarse con la base real sin levantar Next (igual que `productos-de-seccion-web.ts`). Solo cambia la
 * PERTENENCIA y los interruptores: no toca el precio, la receta ni el stock de ningún producto, y nada se borra (quitar termina el vínculo con quién y cuándo).
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/miembros-de-familia-web.test.ts`):
 *  - **El permiso es del caso de uso y de la consulta.** Ver exige `productos.ver` y cambiar `productos.editar` con alcance sobre todas las sucursales, dentro de su transacción: acá no se decide
 *    ningún permiso. Una familia de otra empresa es indistinguible de una que no existe: el genérico.
 *  - **La empresa y la persona las pone el servidor**: el pedido no las trae (lista de permitidos en `entradas-de-miembros-de-familia.ts`).
 *  - **Repetir no duplica ni deshace.** Los interruptores son un ESTADO, no un alternar; agregar lo que ya está y quitar lo que ya no está son `yaEstaba`, sin escribir ni auditar. Con una versión
 *    vieja de la familia y otro estado el caso de uso rechaza (el genérico): dos personas a la vez no se pisan (la familia se toma con `FOR UPDATE` y cada cambio sube su versión).
 *  - **Un producto está en una sola familia**: agregarlo a otra rechaza (`PRODUCTO_EN_OTRA_FAMILIA`, que acá sale como el genérico) y el índice único de la base lo garantiza ante dos pedidos a la vez.
 *  - **Los candidatos son lo que se vende** (clases VENDIBLE y REVENTA, activos), sin los que ya están en la familia.
 *  - **Todo cambio deja registro**: auditoría en la misma transacción (quién, cuándo, antes y después).
 *  - **Nada de más sale.** Lista blanca campo por campo: el id, el nombre, el estado y la versión de la familia y, de cada producto, su id, su nombre y si está activo.
 *  - **Todo resultado sale por el camino común** (`aRespuesta`, ADR-016, con `traducirErrorDeCatalogo`): un fallo inesperado sale sin detalle y con referencia.
 */

export type DependenciasDeMiembrosDeFamiliaWeb = Readonly<{
  casosDeUso: () => Pick<
    CasosDeUsoDeCatalogo,
    | "editarFamilia"
    | "agregarProductoAFamilia"
    | "quitarProductoDeFamilia"
    | "cambiarNombreEnLaFamilia"
  >;
  consultas: () => Pick<ConsultasDeCatalogo, "verFamilia" | "listarProductos">;
  respuesta: DependenciasDeRespuesta;
}>;

/** Un producto de la familia tal como lo dibuja la ficha. */
export type MiembroParaLaFicha = Readonly<{
  productoId: string;
  nombre: string;
  /** Cómo se llama dentro de la familia (solo para mostrar en la carta y el POS), o `null`: se ve el nombre completo. */
  nombreEnLaFamilia: string | null;
  activo: boolean;
}>;

/** La familia tal como la dibuja la ficha: sus datos, sus interruptores, la versión que se vio y sus productos en el orden de la familia. */
export type FamiliaParaLaFicha = Readonly<{
  id: string;
  nombre: string;
  activa: boolean;
  version: number;
  agruparEnCarta: boolean;
  agruparEnPos: boolean;
  /** La forma que eligió la persona para la carta; `null` = la regla automática (nadie la tocó). */
  formaElegida: FormaDeLaFamiliaEnLaCarta | null;
  /** «Mayor precio primero»: sus productos salen de mayor a menor precio en la carta y el POS; `false` = el orden de alta. */
  mayorPrecioPrimero: boolean;
  miembros: readonly MiembroParaLaFicha[];
}>;

/** Un producto que se puede agregar a la familia, y si falta completarlo (entonces no se puede elegir). */
export type CandidatoDeFamilia = Readonly<{ id: string; nombre: string; faltaCompletar: boolean }>;

/** La familia con una página de los productos que se le pueden agregar. */
export type CandidatosDeFamilia = Readonly<{
  familia: Readonly<{ id: string; nombre: string; version: number }>;
  candidatos: readonly CandidatoDeFamilia[];
  /** La clave de la página que sigue; `null` en la última. */
  siguiente: string | null;
}>;

const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

const conError = (error: unknown, d: DependenciasDeMiembrosDeFamiliaWeb): Respuesta<never> => ({
  ok: false,
  error: errorAPublico(traducirErrorDeCatalogo(error), d.respuesta),
});

/** Una familia de la empresa con sus productos (`productos.ver`). Un `familiaId` que no tiene forma de id, o que no es de una familia de la empresa, es el genérico. Es una LECTURA: no escribe ni audita. */
export async function verLaFamilia(
  d: DependenciasDeMiembrosDeFamiliaWeb,
  contexto: ContextoOperativo,
  familiaId: string,
): Promise<Respuesta<FamiliaParaLaFicha>> {
  if (!identificador.safeParse(familiaId).success) return { ok: false, error: GENERICO };
  try {
    const ficha = await d.consultas().verFamilia(contexto, { familiaId });
    if (!ficha.ok) return conError(ficha.error, d);
    const f = ficha.valor.familia;
    return {
      ok: true,
      dato: {
        id: f.id,
        nombre: f.nombre,
        activa: f.activa,
        version: f.version,
        agruparEnCarta: f.agruparEnCarta,
        agruparEnPos: f.agruparEnPos,
        formaElegida: f.formaElegida,
        mayorPrecioPrimero: f.mayorPrecioPrimero,
        miembros: ficha.valor.miembros.map((m) => ({
          productoId: m.productoId,
          nombre: m.nombre,
          nombreEnLaFamilia: m.nombreEnLaFamilia,
          activo: m.activo,
        })),
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** Lo que devuelve un cambio: la familia y si ya estaba así (no se escribió nada). */
export type ResultadoDeCambioDeFamilia = Readonly<{ familiaId: string; yaEstaba: boolean }>;

/** Fija los dos interruptores de la familia y, si vienen, la forma de mostrarla en la carta y «Mayor precio primero» (el estado que se quiere, no un alternar). `crudo`: `{ familiaId, versionEsperada, agruparEnCarta, agruparEnPos, formaEnLaCarta?, mayorPrecioPrimero? }`. */
export async function guardarLosInterruptores(
  d: DependenciasDeMiembrosDeFamiliaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeCambioDeFamilia>> {
  const pedido = leerElPedidoDeLosInterruptores(crudo);
  if (!pedido.ok) return { ok: false, error: GENERICO };
  const {
    familiaId,
    versionEsperada,
    agruparEnCarta,
    agruparEnPos,
    formaEnLaCarta,
    mayorPrecioPrimero,
  } = pedido.valor;
  try {
    const hecho = await d.casosDeUso().editarFamilia(contexto, {
      familiaId,
      versionEsperada,
      agruparEnCarta,
      agruparEnPos,
      ...(formaEnLaCarta === undefined ? {} : { formaEnLaCarta }),
      ...(mayorPrecioPrimero === undefined ? {} : { mayorPrecioPrimero }),
    });
    return aRespuesta(
      hecho.ok ? hecho : err(traducirErrorDeCatalogo(hecho.error)),
      d.respuesta,
      (salida) => ({ familiaId, yaEstaba: salida.yaEstaba }),
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

async function cambiarUnMiembro(
  d: DependenciasDeMiembrosDeFamiliaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
  agregar: boolean,
): Promise<Respuesta<ResultadoDeCambioDeFamilia>> {
  const pedido = leerElPedidoDeUnMiembro(crudo);
  if (!pedido.ok) return { ok: false, error: GENERICO };
  const { familiaId, productoId, versionEsperada } = pedido.valor;
  try {
    const casos = d.casosDeUso();
    const hecho = agregar
      ? await casos.agregarProductoAFamilia(contexto, { familiaId, productoId, versionEsperada })
      : await casos.quitarProductoDeFamilia(contexto, { familiaId, productoId, versionEsperada });
    return aRespuesta(
      hecho.ok ? hecho : err(traducirErrorDeCatalogo(hecho.error)),
      d.respuesta,
      (salida) => ({ familiaId, yaEstaba: salida.yaEstaba }),
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/**
 * Pone, cambia o quita (`null`) el nombre de un producto DENTRO de la familia: solo cambia cómo se muestra en la carta y el POS. Es el ESTADO que se quiere, no un alternar: repetirlo es `yaEstaba`;
 * con la versión vieja y otro estado rechaza; un nombre ya usado por otro producto de la familia sale con su texto propio. `crudo`: `{ familiaId, productoId, versionEsperada, nombreEnLaFamilia }`.
 */
export async function cambiarElNombreEnLaFamilia(
  d: DependenciasDeMiembrosDeFamiliaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeCambioDeFamilia>> {
  const pedido = leerElPedidoDelNombreEnLaFamilia(crudo);
  if (!pedido.ok) return { ok: false, error: GENERICO };
  const { familiaId, productoId, versionEsperada, nombreEnLaFamilia } = pedido.valor;
  try {
    const hecho = await d.casosDeUso().cambiarNombreEnLaFamilia(contexto, {
      familiaId,
      productoId,
      versionEsperada,
      nombreEnLaFamilia,
    });
    return aRespuesta(
      hecho.ok ? hecho : err(traducirErrorDeCatalogo(hecho.error)),
      d.respuesta,
      (salida) => ({ familiaId, yaEstaba: salida.yaEstaba }),
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** Agrega un producto a la familia (`yaEstaba` si ya era de ella; en otra familia rechaza). `crudo`: `{ familiaId, productoId, versionEsperada }`. */
export const agregarALaFamilia = (
  d: DependenciasDeMiembrosDeFamiliaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeCambioDeFamilia>> => cambiarUnMiembro(d, contexto, crudo, true);

/** Quita un producto de la familia (`yaEstaba` si ya no era de ella). El producto queda suelto; no cambia su precio ni su receta. `crudo`: `{ familiaId, productoId, versionEsperada }`. */
export const quitarDeLaFamilia = (
  d: DependenciasDeMiembrosDeFamiliaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeCambioDeFamilia>> => cambiarUnMiembro(d, contexto, crudo, false);

/**
 * Una página de los productos que se le pueden agregar a la familia: activos, de las clases que se venden (VENDIBLE y REVENTA), por nombre, filtrados por el texto buscado, sin los que ya están en
 * la familia. Una página puede quedar con menos de 50 (o vacía) y aun así traer `siguiente`: los de la familia se descartan después de la consulta. Es una LECTURA: no escribe ni audita.
 */
export async function verLosCandidatosDeFamilia(
  d: DependenciasDeMiembrosDeFamiliaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<CandidatosDeFamilia>> {
  const pedido = leerLaBusquedaDeCandidatosDeFamilia(crudo);
  if (!pedido.ok) return { ok: false, error: GENERICO };
  const { familiaId, consulta } = pedido.valor;
  const familia = await verLaFamilia(d, contexto, familiaId);
  if (!familia.ok) return familia;
  const resumen = {
    id: familia.dato.id,
    nombre: familia.dato.nombre,
    version: familia.dato.version,
  };
  const pagina =
    consulta === null || consulta.despues === "" ? undefined : leerLaPagina(consulta.despues);
  if (consulta === null || pagina === null) {
    return { ok: true, dato: { familia: resumen, candidatos: [], siguiente: null } };
  }
  try {
    const productos = await d.consultas().listarProductos(contexto, {
      claseDeUso: ["VENDIBLE", "REVENTA"],
      activo: true,
      ...(consulta.texto === undefined ? {} : { texto: consulta.texto }),
      ...(pagina === undefined ? {} : { despuesDe: pagina }),
    });
    if (!productos.ok) return conError(productos.error, d);
    const yaEstan = new Set(familia.dato.miembros.map((m) => m.productoId));
    return {
      ok: true,
      dato: {
        familia: resumen,
        candidatos: productos.valor.productos
          .filter((p) => !yaEstan.has(p.id))
          .map((p) => ({
            id: p.id,
            nombre: p.nombre,
            faltaCompletar: p.estado === "FALTA_COMPLETAR",
          })),
        siguiente:
          productos.valor.siguiente === null ? null : codificarLaPagina(productos.valor.siguiente),
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
