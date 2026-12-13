import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  claseAlQueSeCambia,
  esClaseComprable,
  esClaseDeUso,
  seControlaStockLaClase,
  seProduceLaClase,
  vendeLaClase,
} from "../modulos/catalogo/publico";
import { ALICUOTAS_DEL_PRODUCTO } from "../modulos/fiscal/publico";
import { err } from "../primitivas/resultado/resultado";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errorAPublico,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import { identificador } from "./entradas-de-facturacion";
import {
  entradaDeEditarProducto,
  entradaDeEditarSeccionDeCartaDeProducto,
  leerElPedidoDeLaFicha,
} from "./entradas-de-ficha-de-producto";
import { traducirErrorDeCatalogo } from "./errores-de-catalogo";
import type { Web } from "./web";

/**
 * La ficha de datos de un producto (A1, T2a; maqueta aprobada `productos.html`, solapa «Datos»): ver y guardar nombre, nombre de cocina, código, código de barras, alícuota de
 * IVA y sección de la carta. La clase y la unidad se ven pero `editarProducto` no las acepta (la clase se cambia entre vendible y reventa con `cambiarClaseDeProducto`). Vive acá, y no en `apps/web`, para probarse con la base real sin
 * levantar Next (igual que `medios-de-pago-web.ts`).
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/ficha-de-producto-web.test.ts`):
 *  - **El permiso es del caso de uso y de la consulta.** Ver exige `productos.ver` y guardar `productos.editar` (con alcance sobre todas las sucursales) al guard dentro de su
 *    transacción: acá no se decide ningún permiso. Con `catalogo` en desarrollo (hoy) o sin el permiso sale el motivo del guard, sin dato alguno.
 *  - **La empresa y la persona las pone el servidor**: el pedido no las trae. Un producto de otra empresa es indistinguible de uno que no existe: el genérico.
 *  - **Dos guardados a la vez no se pisan.** El pedido lleva la versión que la pantalla vio; con una vieja el caso de uso rechaza sin escribir (el genérico).
 *  - **Repetir no duplica.** Guardar lo que ya está guardado devuelve lo vigente sin escribir ni auditar (regla `SIN_CAMBIOS` del caso de uso), aunque la versión sea vieja: por eso el
 *    pedido no lleva clave de idempotencia y el doble toque es una sola escritura.
 *  - **Lo que esta pantalla no edita no se pierde.** La descripción y todo campo que el pedido no trae se toman de lo guardado, leído por el servidor (`entradas-de-ficha-de-producto.ts`).
 *  - **Nada de más sale.** Lista blanca campo por campo: no salen la versión de las opciones, el estado, el precio ni la descripción.
 *  - **Todo resultado sale por el camino común** (`aRespuesta`, ADR-016, con `traducirErrorDeCatalogo`): un fallo inesperado sale sin detalle y con referencia.
 *  - **Guardar es DOS escrituras atómicas, cada una con su transacción** (separación de la vidriera, decisión del dueño): `editarProducto` (catálogo: nombre, código,
 *    alícuota…) y, si sale bien, `editarSeccionDeCartaDeProducto` (vidriera), con la versión que dejó la primera. Si la segunda falla, lo primero YA QUEDÓ guardado
 *    (no hay rollback entre las dos: son dos acciones de negocio distintas bajo un mismo botón, mismo riesgo temporal que ya se asumió con la foto); el error que
 *    sale es el de la segunda escritura, traducido igual que cualquier otro (sin texto especial para «a medias»: SUPUESTO (DEC-CAT-044) a confirmar, ver el informe).
 */

export type DependenciasDeFichaDeProductoWeb = Readonly<{
  casosDeUso: () => Pick<ReturnType<Web["casosDeUsoDeCatalogo"]>, "editarProducto">;
  casosDeUsoDeVidriera: () => Pick<
    ReturnType<Web["casosDeUsoDeVidriera"]>,
    "editarSeccionDeCartaDeProducto"
  >;
  consultas: () => Pick<
    ReturnType<Web["consultasDeCatalogo"]>,
    "verProducto" | "listarSeccionesDeCarta"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

/**
 * La ficha para la pantalla. `alicuotas` y `secciones` son lo que se ofrece (las secciones, solo las activas); `unidadBaseId` es el código de la unidad (no se cambia); `seccion` es la
 * guardada con su nombre, también si está desactivada (A2i: `verProducto` la trae).
 */
export type FichaParaLaPantalla = Readonly<{
  id: string;
  version: number;
  nombre: string;
  claseDeUso: string;
  unidadBaseId: string;
  /** `false`: el producto está desactivado (no se ofrece en la venta ni en la carta; conserva su historia). */
  activo: boolean;
  /** Si la clase lleva nombre de cocina, alícuota y sección. */
  seVende: boolean;
  /** Si la clase se compra (materia prima, insumo o reventa): solo ahí la ficha enlaza a «Cómo se compra», las presentaciones (una sola regla: `esClaseComprable`). */
  seCompra: boolean;
  /** Si la ficha puede ofrecer el tilde «Se controla el stock»: la clase se controla y el producto está activo (una sola regla: `seControlaStockLaClase`). */
  admiteControlDeStock: boolean;
  /** La clase a la que pasa el botón «Cambiar clase» (vendible <-> reventa); `null` si la clase del producto no se cambia: ahí la ficha no ofrece el botón (una sola regla: `claseAlQueSeCambia`). */
  claseAlCambiar: "VENDIBLE" | "REVENTA" | null;
  /** Si la clase puede tener STOCK PROPIO (elaborado o vendible, y activo): la pantalla lo ofrece solo con la perilla `produccion` encendida (una sola regla: `seProduceLaClase`). */
  admiteStockPropio: boolean;
  nombreDeCocina: string | null;
  codigo: string | null;
  codigoDeBarras: string | null;
  alicuota: string | null;
  seccion: Readonly<{ id: string; nombre: string; activa: boolean }> | null;
  /** Las alícuotas que ofrece el producto, en el orden en que se muestran (una sola fuente: el módulo fiscal). */
  alicuotas: readonly string[];
  secciones: readonly Readonly<{ id: string; nombre: string }>[];
}>;

const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

/** La clase a la que pasaría el botón «Cambiar clase», o `null` si la clase del producto no se cambia (la regla es del dominio: `claseAlQueSeCambia`). */
function claseParaElBoton(clase: string): "VENDIBLE" | "REVENTA" | null {
  if (!esClaseDeUso(clase)) return null;
  const otra = claseAlQueSeCambia(clase);
  return otra === "VENDIBLE" || otra === "REVENTA" ? otra : null;
}

/** Los datos de un producto de la empresa, con las secciones de la carta que se pueden elegir. Es una LECTURA: no escribe ni audita. */
export async function verLaFichaDeProducto(
  d: DependenciasDeFichaDeProductoWeb,
  contexto: ContextoOperativo,
  productoId: string,
): Promise<Respuesta<FichaParaLaPantalla>> {
  // Lo que no tiene la forma de un id no puede ser el de ningún producto: no se consulta.
  if (!identificador.safeParse(productoId).success) return { ok: false, error: GENERICO };
  try {
    const ficha = await d.consultas().verProducto(contexto, { productoId });
    if (!ficha.ok) return conError(ficha.error, d);
    if (ficha.valor === null) return { ok: false, error: GENERICO };
    const secciones = await d.consultas().listarSeccionesDeCarta(contexto);
    if (!secciones.ok) return conError(secciones.error, d);
    const p = ficha.valor.producto;
    return {
      ok: true,
      dato: {
        id: p.id,
        version: p.version,
        nombre: p.nombre,
        claseDeUso: p.claseDeUso,
        unidadBaseId: p.unidadBaseId,
        activo: p.activo,
        seVende: vendeLaClase(p.claseDeUso),
        seCompra: esClaseComprable(p.claseDeUso),
        admiteControlDeStock: p.activo && seControlaStockLaClase(p.claseDeUso),
        admiteStockPropio: p.activo && seProduceLaClase(p.claseDeUso),
        claseAlCambiar: p.activo ? claseParaElBoton(p.claseDeUso) : null,
        nombreDeCocina: p.nombreDeCocina,
        codigo: p.codigo,
        codigoDeBarras: p.codigoDeBarras,
        alicuota: p.alicuota,
        seccion:
          ficha.valor.seccion === null
            ? null
            : {
                id: ficha.valor.seccion.id,
                nombre: ficha.valor.seccion.nombre,
                activa: ficha.valor.seccion.activa,
              },
        alicuotas: ALICUOTAS_DEL_PRODUCTO,
        secciones: secciones.valor.map((s) => ({ id: s.id, nombre: s.nombre })),
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** Guarda los datos de un producto; devuelve su id y la versión vigente. Ver las reglas arriba. */
export async function guardarLaFichaDeProducto(
  d: DependenciasDeFichaDeProductoWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ productoId: string; version: number }>>> {
  const pedido = leerElPedidoDeLaFicha(crudo);
  if (!pedido.ok) return { ok: false, error: GENERICO };
  // El nombre vacío tiene su texto aprobado («Falta el nombre»); cualquier otro nombre inválido es del dominio.
  if (pedido.valor.nombre.trim() === "") {
    return {
      ok: false,
      error: errorAPublico({ codigo: "CATALOGO_FALTA_EL_NOMBRE", campo: "nombre" }, d.respuesta),
    };
  }
  try {
    const leida = await d
      .consultas()
      .verProducto(contexto, { productoId: pedido.valor.productoId });
    if (!leida.ok) return conError(leida.error, d);
    if (leida.valor === null) return { ok: false, error: GENERICO };
    const producto = leida.valor.producto;
    const editado = await d
      .casosDeUso()
      .editarProducto(contexto, entradaDeEditarProducto(pedido.valor, producto));
    if (!editado.ok) return conError(traducirErrorDeCatalogo(editado.error), d);
    // Segunda escritura, atómica y propia (vidriera): la sección de la carta, con la versión que dejó la de arriba. Si el producto no cambió de sección, es
    // `yaEstaba` y no escribe ni audita de nuevo (doble clic en «Guardar» sin tocar nada es, igual que antes, una sola escritura real).
    const conSeccion = await d.casosDeUsoDeVidriera().editarSeccionDeCartaDeProducto(contexto, {
      ...entradaDeEditarSeccionDeCartaDeProducto(pedido.valor, producto, editado.valor.version),
    });
    return aRespuesta(
      conSeccion.ok ? conSeccion : err(traducirErrorDeCatalogo(conSeccion.error)),
      d.respuesta,
      (salida) => ({ productoId: producto.id, version: salida.version }),
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

const conError = (error: unknown, d: DependenciasDeFichaDeProductoWeb): Respuesta<never> => ({
  ok: false,
  error: errorAPublico(traducirErrorDeCatalogo(error), d.respuesta),
});
