import {
  errorDeCodigo,
  type ErrorPublico,
  type Respuesta,
} from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { ALICUOTAS_DEL_PRODUCTO } from "../modulos/fiscal/publico";
import { CLASES_DE_USO, admiteAlicuotaLaClase, vendeLaClase } from "../modulos/catalogo/publico";
import { err } from "../primitivas/resultado/resultado";
import { UNIDADES } from "../primitivas/unidades/unidades";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errorAPublico,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import { entradaDeCrearProducto, leerElPedidoDeAlta } from "./entradas-de-alta-de-producto";
import { traducirErrorDeCatalogo } from "./errores-de-catalogo";
import type { Web } from "./web";

/**
 * El alta de un producto (A1, T6; maqueta aprobada `productos.html`, «Nuevo producto»): lo que la pantalla ofrece y crear el producto. Vive acá, y no en `apps/web`, para probarse
 * con la base real sin levantar Next (igual que `ficha-de-producto-web.ts`).
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/alta-de-producto-web.test.ts`):
 *  - **El permiso es del caso de uso y de la consulta.** Crear exige `productos.crear` (con alcance sobre todas las sucursales) al guard dentro de su transacción y las secciones
 *    que se ofrecen, `productos.ver`: acá no se decide ningún permiso. Con `catalogo` en desarrollo (hoy) o sin el permiso sale el motivo del guard, sin dato alguno.
 *  - **La empresa y la persona las pone el servidor**: el pedido no las trae. Una sección de otra empresa no se ve: «no permitido».
 *  - **Repetir no duplica.** El pedido lleva la clave de creación que fijó la página (el `id` del producto): el mismo pedido otra vez devuelve el producto ya creado, sin escribir ni
 *    auditar; la misma clave con otro contenido, o dos altas a la vez con el mismo nombre, dan una sola alta y el resto el rechazo.
 *  - **Un nombre, código o código de barras repetido no crea nada** (también contra los desactivados): sale con el texto aprobado del campo que lo causó.
 *  - **Es el alta completa**: pide la alícuota si el producto se vende y no queda en «Falta completar». La rápida (solo nombre, clase y unidad) es de la compra y la receta, y no está acá.
 *  - **La materia prima nueva nace controlando stock** (E1-01, dueño): sin esto una compra de la materia prima mostraba «Entra a tu stock» y no movía nada. Después de crear, `controlarArticulo` (su propio
 *    permiso: `articulos.controlar`, con alcance sobre toda la empresa). Son dos transacciones (catálogo y stock son módulos distintos): si se corta entre las dos queda el producto creado y sin controlar
 *    (consistente), y repetir el mismo pedido termina el control sin duplicar nada (`yaEstaba`). Sin el permiso de controlar el producto SE CREA igual y la respuesta dice `sinControlar: true`. Las
 *    La reventa nace sin controlar, igual que antes, salvo que la persona tilde «Se controla el stock» en el alta (H9): entonces sigue el mismo camino que la materia prima. Las otras clases no cambian.
 *  - **Nada de más sale.** Lo ofrecido sale por lista blanca campo por campo.
 *  - **Todo resultado sale por el camino común** (`aRespuesta`, ADR-016, con `traducirErrorDeCatalogo`): un fallo inesperado sale sin detalle y con referencia.
 */

export type DependenciasDeAltaDeProductoWeb = Readonly<{
  casosDeUso: () => Pick<ReturnType<Web["casosDeUsoDeCatalogo"]>, "crearProducto">;
  casosDeUsoDeStock: () => Pick<ReturnType<Web["casosDeUsoDeStock"]>, "controlarArticulo">;
  consultas: () => Pick<ReturnType<Web["consultasDeCatalogo"]>, "listarSeccionesDeCarta">;
  respuesta: DependenciasDeRespuesta;
}>;

/** Lo que el formulario del alta ofrece. Una sola fuente por lista: las clases, las unidades y las alícuotas, de sus módulos; las secciones, de la consulta. */
export type OpcionesDelAlta = Readonly<{
  /** Cada clase, con si lleva nombre de cocina y sección (`seVende`) y si lleva alícuota. */
  clases: readonly Readonly<{ valor: string; seVende: boolean; admiteAlicuota: boolean }>[];
  /** Los códigos de las unidades (los nombres que se ven son del vocabulario). */
  unidades: readonly string[];
  alicuotas: readonly string[];
  secciones: readonly Readonly<{ id: string; nombre: string }>[];
}>;

const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

/** Lo que se ofrece al crear un producto de la empresa. Es una LECTURA: no escribe ni audita. */
export async function verLasOpcionesDelAlta(
  d: DependenciasDeAltaDeProductoWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<OpcionesDelAlta>> {
  try {
    const secciones = await d.consultas().listarSeccionesDeCarta(contexto);
    if (!secciones.ok) return conError(secciones.error, d);
    return {
      ok: true,
      dato: {
        clases: CLASES_DE_USO.map((valor) => ({
          valor,
          seVende: vendeLaClase(valor),
          admiteAlicuota: admiteAlicuotaLaClase(valor),
        })),
        unidades: Object.keys(UNIDADES),
        alicuotas: ALICUOTAS_DEL_PRODUCTO,
        secciones: secciones.valor.map((s) => ({ id: s.id, nombre: s.nombre })),
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** Lo que devuelve el alta: el producto, si ya existía, si quedó controlando stock y si le tocaba controlarlo y no se pudo (`sinControlar`: falta de permiso o de módulo). */
export type ResultadoDelAlta = Readonly<{
  productoId: string;
  yaExistia: boolean;
  controlado: boolean;
  sinControlar: boolean;
}>;

/** Los rechazos del control por falta de permiso, de alcance o de módulo: el producto queda creado y sin controlar. Lo demás no es «sin permiso»: es un error. */
const SIN_CONTROL: ReadonlySet<unknown> = new Set([
  "SIN_PERMISO",
  "SIN_CAPACIDAD",
  "MODULO_EN_DESARROLLO",
  "MODULO_NO_ACTIVO",
  "MODULO_EN_SOLO_LECTURA",
  "SUCURSAL_FUERA_DE_ALCANCE",
]);

/** Las que nacen controlando stock: la materia prima siempre (dueño, E1-01) y la reventa solo si la persona tildó «Se controla el stock» al crearla (H9 de Usuario 0; sin tildar nace como siempre, sin controlar). */
const naceControlandoStock = (p: Readonly<{ claseDeUso: string; seControlaElStock: boolean }>) =>
  p.claseDeUso === "MATERIA_PRIMA" || (p.claseDeUso === "REVENTA" && p.seControlaElStock);

function errorDelControl(error: unknown, d: DependenciasDeAltaDeProductoWeb): ErrorPublico {
  return typeof error === "string" && error !== "ERROR_DE_LA_BASE_NO_TRADUCIDO"
    ? GENERICO
    : errorAPublico(error, d.respuesta);
}

/** Crea un producto; devuelve su id y si ya existía (la misma clave de creación otra vez) y, si es materia prima, lo deja controlando stock. Ver las reglas arriba. */
export async function crearElProducto(
  d: DependenciasDeAltaDeProductoWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ResultadoDelAlta>> {
  const pedido = leerElPedidoDeAlta(crudo);
  if (!pedido.ok) return { ok: false, error: GENERICO };
  // El nombre vacío tiene su texto aprobado («Falta el nombre»); cualquier otro nombre inválido es del dominio.
  if (pedido.valor.nombre.trim() === "") {
    return {
      ok: false,
      error: errorAPublico({ codigo: "CATALOGO_FALTA_EL_NOMBRE", campo: "nombre" }, d.respuesta),
    };
  }
  try {
    const creado = await d
      .casosDeUso()
      .crearProducto(contexto, entradaDeCrearProducto(pedido.valor));
    const respuesta = aRespuesta(
      creado.ok ? creado : err(traducirErrorDeCatalogo(creado.error)),
      d.respuesta,
      (salida) => ({ productoId: salida.productoId, yaExistia: salida.yaExistia }),
    );
    if (!respuesta.ok) return respuesta;
    const { productoId, yaExistia } = respuesta.dato;
    if (!naceControlandoStock(pedido.valor)) {
      return { ok: true, dato: { productoId, yaExistia, controlado: false, sinControlar: false } };
    }
    const control = await d.casosDeUsoDeStock().controlarArticulo(contexto, { productoId });
    if (control.ok) {
      return { ok: true, dato: { productoId, yaExistia, controlado: true, sinControlar: false } };
    }
    if (SIN_CONTROL.has(control.error)) {
      return { ok: true, dato: { productoId, yaExistia, controlado: false, sinControlar: true } };
    }
    return { ok: false, error: errorDelControl(control.error, d) };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

const conError = (error: unknown, d: DependenciasDeAltaDeProductoWeb): Respuesta<never> => ({
  ok: false,
  error: errorAPublico(traducirErrorDeCatalogo(error), d.respuesta),
});
