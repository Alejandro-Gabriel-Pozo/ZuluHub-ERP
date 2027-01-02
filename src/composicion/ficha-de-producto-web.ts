import { direccionCanonica } from "../capacidades/activos/direccion-externa";
import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  claseAlQueSeCambia,
  esClaseComprable,
  esClaseDeUso,
  fraccionesAdmitidasEn,
  PORCIONES_PERMITIDAS,
  seControlaStockLaClase,
  seProduceLaClase,
  traducirErroresDeCatalogo,
  admiteAlicuotaLaClase,
  vendeLaClase,
  type EntradaDeEditarProducto,
  type ErrorDeCatalogo,
  type SalidaDeEditarProducto,
  type TxDeCatalogo,
} from "../modulos/catalogo/publico";
import type {
  EntradaDeEditarFotoDeProducto,
  EntradaDeEditarSeccionDeCartaDeProducto,
  SalidaDeEditarFotoDeProducto,
  SalidaDeEditarSeccionDeCartaDeProducto,
} from "../modulos/vidriera/publico";
import { ALICUOTAS_DEL_PRODUCTO } from "../modulos/fiscal/publico";
import { err, type Resultado } from "../primitivas/resultado/resultado";
import type { Transacciones } from "../puertos/transacciones";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errorAPublico,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import { identificador } from "./entradas-de-facturacion-lectura";
import {
  entradaDeEditarFotoDeProducto,
  entradaDeEditarProducto,
  entradaDeEditarSeccionDeCartaDeProducto,
  leerElPedidoDeLaFicha,
  leerElPedidoDeLaFoto,
} from "./entradas-de-ficha-de-producto";
import { errorDeAlcanceDeLaFicha, traducirErrorDeCatalogo } from "./errores-de-catalogo";
import type { Web } from "./web";

/** El cuerpo `editarProductoEnTx` de catálogo, o uno falso en las pruebas sin base: igual forma, sin transacción propia (la abre quien llama). */
type EditarProductoEnTx = (
  tx: TxDeCatalogo,
  contexto: ContextoOperativo,
  entrada: EntradaDeEditarProducto,
  reglas: ReglasDeEmpresa,
) => Promise<Resultado<SalidaDeEditarProducto, ErrorDeCatalogo>>;

/** El cuerpo `editarSeccionDeCartaDeProductoEnTx` de carta, o uno falso en las pruebas sin base. */
type EditarSeccionDeCartaDeProductoEnTx = (
  tx: TxDeCatalogo,
  contexto: ContextoOperativo,
  entrada: EntradaDeEditarSeccionDeCartaDeProducto,
  reglas: ReglasDeEmpresa,
) => Promise<Resultado<SalidaDeEditarSeccionDeCartaDeProducto, ErrorDeCatalogo>>;

/** El cuerpo `editarFotoDeProductoEnTx` de carta, o uno falso en las pruebas sin base. */
type EditarFotoDeProductoEnTx = (
  tx: TxDeCatalogo,
  contexto: ContextoOperativo,
  entrada: EntradaDeEditarFotoDeProducto,
  reglas: ReglasDeEmpresa,
) => Promise<Resultado<SalidaDeEditarFotoDeProducto, ErrorDeCatalogo>>;

/**
 * La ficha de datos de un producto (A1, T2a; maqueta aprobada `productos.html`, solapa «Datos»): ver y guardar nombre, nombre de cocina, código, código de barras, alícuota de
 * IVA, sección de la carta y foto. La clase y la unidad se ven pero `editarProducto` no las acepta (la clase se cambia entre vendible y reventa con `cambiarClaseDeProducto`). Vive acá, y no en `apps/web`, para probarse con la base real sin
 * levantar Next (igual que `medios-de-pago-web.ts`).
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/ficha-de-producto-web.test.ts`):
 *  - **El permiso es del caso de uso y de la consulta.** Ver exige `productos.ver` y guardar `productos.editar` (con alcance sobre todas las sucursales) al guard dentro de su
 *    transacción: acá no se decide ningún permiso. Con `catalogo` en desarrollo (hoy) o sin el permiso sale el motivo del guard, sin dato alguno.
 *  - **La empresa y la persona las pone el servidor**: el pedido no las trae. Un producto de otra empresa es indistinguible de uno que no existe: el genérico.
 *  - **Dos guardados a la vez no se pisan.** El pedido lleva la versión que la pantalla vio; con una vieja el caso de uso rechaza sin escribir (el genérico).
 *  - **Repetir no duplica.** Guardar lo que ya está guardado devuelve lo vigente sin escribir ni auditar (regla `SIN_CAMBIOS`/`yaEstaba` de cada caso de uso), aunque la
 *    versión sea vieja: por eso el pedido no lleva clave de idempotencia y el doble toque es una sola escritura real.
 *  - **Lo que esta pantalla no edita no se pierde.** La descripción y todo campo que el pedido no trae se toman de lo guardado, leído por el servidor (`entradas-de-ficha-de-producto.ts`).
 *  - **Nada de más sale.** Lista blanca campo por campo: no salen la versión de las opciones, el estado, el precio ni la descripción.
 *  - **Todo resultado sale por el camino común** (`aRespuesta`, ADR-016, con `traducirErrorDeCatalogo`): un fallo inesperado sale sin detalle y con referencia.
 *  - **Guardar es UNA sola transacción, aunque escriba en dos módulos y tres casos de uso** (separación de la carta, decisión del dueño; corregido tras la revisión de
 *    #924: la primera versión abría transacciones aparte y dejaba un estado a medias si un paso posterior fallaba, contra la regla de atomicidad del repositorio). La
 *    composición abre la transacción (`d.transacciones`, la misma `TxDeCatalogo` que ya comparten los dos módulos: no hay Tx propia de carta) y corre adentro, con la
 *    MISMA `tx`, el cuerpo de `editarProducto` (catálogo: nombre, código, alícuota…) y, si sale bien, el de `editarSeccionDeCartaDeProducto` y el de `editarFotoDeProducto`
 *    (carta, en ese orden), cada uno con la versión que dejó el anterior — mismo patrón que `emitirFacturaDeOrigenEnTx` de fiscal (los tres cuerpos, `…EnTx`, no abren su
 *    propia transacción ni traducen: eso lo hace quien los compone, acá). Si cualquiera de los tres falla, SQL revierte los tres: no queda nada escrito, y el error que sale
 *    es el genérico de siempre (nunca «la ficha ya se guardó pero la foto no»: no hay más estado a medias que reportar). Un conflicto de versión entre dos guardados a la
 *    vez lo decide la base (`FOR UPDATE` + versión esperada) dentro de esa misma transacción, como cualquier otro caso de uso.
 */

export type DependenciasDeFichaDeProductoWeb = Readonly<{
  /**
   * La transacción la abre esta composición (ver arriba): catálogo y carta escriben con la MISMA `tx`, así las tres escrituras son todo o
   * nada. Perezosa (función, no valor): armar las dependencias no puede abrir ninguna conexión, o `next build` se rompe sin variables
   * `PEDERNAL_*` (como las demás dependencias de este archivo; corregido tras la revisión de #924, run 49184996333).
   */
  transacciones: () => Transacciones<TxDeCatalogo>;
  reglas: () => ReglasDeEmpresa;
  /** Los cuerpos reales (`web.editarProductoEnTx`/`web.editarSeccionDeCartaDeProductoEnTx`/`web.editarFotoDeProductoEnTx`); las pruebas sin base ponen uno falso. */
  editarProductoEnTx: EditarProductoEnTx;
  editarSeccionDeCartaDeProductoEnTx: EditarSeccionDeCartaDeProductoEnTx;
  editarFotoDeProductoEnTx: EditarFotoDeProductoEnTx;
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
  /** Si la clase puede guardar la alícuota de IVA. */
  admiteAlicuota: boolean;
  /** Si la clase se compra (materia prima, insumo o reventa): solo ahí la ficha enlaza a «Cómo se compra», las presentaciones (una sola regla: `esClaseComprable`). */
  seCompra: boolean;
  /** Si la ficha puede ofrecer el tilde «Se controla el stock»: la clase se controla y el producto está activo (una sola regla: `seControlaStockLaClase`). */
  admiteControlDeStock: boolean;
  /** La clase a la que pasa el botón «Cambiar clase» (vendible <-> reventa); `null` si la clase del producto no se cambia: ahí la ficha no ofrece el botón (una sola regla: `claseAlQueSeCambia`). */
  claseAlCambiar: "VENDIBLE" | "REVENTA" | null;
  /** Las porciones en que se vende hoy (2, 4, 8; vacía = por unidad). */
  porcionesOfrecidas: readonly number[];
  /** Las porciones que el catálogo permite (2, 4 y 8): la pantalla dibuja una casilla por cada una; no copia la lista. */
  porcionesPermitidas: readonly number[];
  /** Si la ficha puede ofrecer «Cómo se vende» (fracciones): el producto está activo, se vende y es «por unidad» (una sola regla: `fraccionesAdmitidasEn`). */
  admiteFracciones: boolean;
  /** Si la clase puede tener STOCK PROPIO (elaborado o vendible, y activo): la pantalla lo ofrece solo con la perilla `produccion` encendida (una sola regla: `seProduceLaClase`). */
  admiteStockPropio: boolean;
  /** Bien o servicio (0426): dato fijo. */
  esServicio: boolean;
  nombreDeCocina: string | null;
  codigo: string | null;
  codigoDeBarras: string | null;
  alicuota: string | null;
  seccion: Readonly<{ id: string; nombre: string; activa: boolean }> | null;
  /** Las alícuotas que ofrece el producto, en el orden en que se muestran (una sola fuente: el módulo fiscal). */
  alicuotas: readonly string[];
  secciones: readonly Readonly<{ id: string; nombre: string }>[];
  /** La foto de la carta en línea (DEC-CAT-044), como la dirección canónica guardada (igual que el logo y la portada de la carta); `null` si no tiene. */
  foto: string | null;
  fotoVisible: boolean;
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
        esServicio: p.tipo === "SERVICIO",
        unidadBaseId: p.unidadBaseId,
        activo: p.activo,
        seVende: vendeLaClase(p.claseDeUso),
        admiteAlicuota: admiteAlicuotaLaClase(p.claseDeUso),
        seCompra: esClaseComprable(p.claseDeUso),
        admiteControlDeStock: p.activo && seControlaStockLaClase(p.claseDeUso),
        porcionesOfrecidas: p.porcionesOfrecidas,
        porcionesPermitidas: PORCIONES_PERMITIDAS,
        admiteFracciones:
          p.activo &&
          vendeLaClase(p.claseDeUso) &&
          fraccionesAdmitidasEn(p.unidadBaseId, p.unidadDeVentaId),
        // Un servicio (0426) no tiene stock propio y es solo vendible.
        admiteStockPropio: p.activo && p.tipo === "BIEN" && seProduceLaClase(p.claseDeUso),
        claseAlCambiar: p.activo && p.tipo === "BIEN" ? claseParaElBoton(p.claseDeUso) : null,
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
        foto: p.foto === null ? null : direccionCanonica(p.foto),
        fotoVisible: p.fotoVisible,
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/**
 * Guarda los datos de un producto; devuelve su id y la versión vigente. Ver las reglas arriba: un solo botón «Guardar» dispara, en UNA
 * sola transacción, `editarProducto` (catálogo), `editarSeccionDeCartaDeProducto` y `editarFotoDeProducto` (carta), cada uno con la versión
 * que deja el anterior.
 */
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
  const pedidoDeLaFoto = leerElPedidoDeLaFoto(crudo);
  if (!pedidoDeLaFoto.ok) return { ok: false, error: GENERICO };
  try {
    const leida = await d
      .consultas()
      .verProducto(contexto, { productoId: pedido.valor.productoId });
    if (!leida.ok) return conError(leida.error, d);
    if (leida.valor === null) return { ok: false, error: GENERICO };
    const producto = leida.valor.producto;
    const reglas = d.reglas();
    // Una sola transacción para las tres escrituras (ver el comentario de arriba): si la sección o la foto fallan, SQL revierte también el nombre/código/alícuota.
    const resultado = await d
      .transacciones()
      .ejecutar(
        { contexto },
        async (tx): Promise<Resultado<Readonly<{ version: number }>, ErrorDeCatalogo>> => {
          const editado = await d.editarProductoEnTx(
            tx,
            contexto,
            entradaDeEditarProducto(pedido.valor, producto),
            reglas,
          );
          if (!editado.ok) return editado;
          // Si el producto no cambió de sección, es `yaEstaba` y no escribe ni audita de nuevo (doble clic en «Guardar» sin tocar nada sigue siendo una sola escritura real).
          const editadaLaSeccion = await d.editarSeccionDeCartaDeProductoEnTx(
            tx,
            contexto,
            entradaDeEditarSeccionDeCartaDeProducto(pedido.valor, producto, editado.valor.version),
            reglas,
          );
          if (!editadaLaSeccion.ok) return editadaLaSeccion;
          // Igual que arriba: una foto que no cambió es `SIN_CAMBIOS` y no vuelve a escribir ni a auditar.
          return d.editarFotoDeProductoEnTx(
            tx,
            contexto,
            entradaDeEditarFotoDeProducto(
              pedidoDeLaFoto.valor,
              producto.id,
              editadaLaSeccion.valor.version,
            ),
            reglas,
          );
        },
      );
    // Dos traducciones, igual que antes de combinar las escrituras: primero la de persistencia a negocio (acá: la que cada `armarX`
    // aplicaba sola al salir de SU transacción), después la de negocio a público (`traducirErrorDeCatalogo`, la de siempre).
    const deNegocio = traducirErroresDeCatalogo(resultado);
    // Dos personas guardando la misma ficha: a la segunda se le dice que los datos cambiaron (texto ya aprobado, DEC-RES-049), no el genérico.
    if (!deNegocio.ok && deNegocio.error === "VERSION_DESACTUALIZADA") {
      return {
        ok: false,
        error: errorAPublico({ codigo: "FISCAL_VERSION_DESACTUALIZADA" }, d.respuesta),
      };
    }
    return aRespuesta(
      deNegocio.ok
        ? deNegocio
        : err(errorDeAlcanceDeLaFicha(deNegocio.error) ?? traducirErrorDeCatalogo(deNegocio.error)),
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
