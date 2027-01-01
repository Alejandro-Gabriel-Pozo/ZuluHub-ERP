import { texto } from "../../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { conTitulo, pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { cargarLaClasificacionDelProducto } from "../../../../../../../servidor/clasificacion";
import {
  cargarElControlDeStock,
  cargarLaExistenciaPropia,
} from "../../../../../../../servidor/control-de-stock";
import { cargarLaFicha } from "../../../../../../../servidor/ficha-de-producto";
import { cargarLaVisibilidad } from "../../../../../../../servidor/ocultar";
import {
  fraccionesEncendidas,
  produccionEncendida,
  puedeCambiarElEstadoDelProducto,
} from "../../../../../../../servidor/ofertas-de-catalogo";
import { lotesEncendidos } from "../../../../../../../servidor/ofertas-de-stock";
import { ofertaConNombreDelPermiso } from "../../../../../../../servidor/permisos-de-la-persona";
import {
  puedeEditarProductos,
  puedeOcultarEnElLocal,
  puedeOcultarEnLaEmpresa,
} from "../../../../../../../servidor/modulos";
import { EnlaceDeAccion } from "../../../../../../../ui/componentes/EnlaceDeAccion";
import { EstadoDeLaFichaDeProducto } from "../../../../../../../ui/plantillas/catalogo/EstadoDeLaFichaDeProducto.cliente";
import { FormaDeVentaDeLaFichaDeProducto } from "../../../../../../../ui/plantillas/catalogo/FormaDeVentaDeLaFichaDeProducto.cliente";
import {
  armarLaFormaDeVenta,
  rotuloDelPaso,
} from "../../../../../../../ui/plantillas/catalogo/modelo-de-forma-de-venta";
import { ClaseDeLaFichaDeProducto } from "../../../../../../../ui/plantillas/catalogo/ClaseDeLaFichaDeProducto.cliente";
import { ClasificacionDelProducto } from "../../../../../../../ui/plantillas/catalogo/ClasificacionDelProducto.cliente";
import { FormularioDeFichaDeProducto } from "../../../../../../../ui/plantillas/catalogo/FormularioDeFichaDeProducto.cliente";
import { armarLaClasificacionDelProducto } from "../../../../../../../ui/plantillas/catalogo/modelo-de-clasificacion";
import {
  armarLaFicha,
  armarLaFranjaDeStockPropio,
} from "../../../../../../../ui/plantillas/catalogo/modelo-de-ficha-de-producto";
import { rutaDeLosPrecios } from "../../../../../../../ui/plantillas/catalogo/modelo-de-precios-de-producto";
import { rutaDeLasOpciones } from "../../../../../../../ui/plantillas/catalogo/modelo-de-opciones";
import { rutaDeLaCompraDelProducto } from "../../../../../../../ui/plantillas/catalogo/modelo-de-presentaciones";
import { armarLaClaseDelProducto } from "../../../../../../../ui/plantillas/catalogo/modelo-de-clase-de-producto";
import { armarElEstadoDelProducto } from "../../../../../../../ui/plantillas/catalogo/modelo-de-estado-de-producto";
import { armarLaVisibilidad } from "../../../../../../../ui/plantillas/catalogo/modelo-de-visibilidad-de-producto";
import { VisibilidadDeLaFichaDeProducto } from "../../../../../../../ui/plantillas/catalogo/VisibilidadDeLaFichaDeProducto.cliente";
import { Pila } from "../../../../../../../ui/primitivas/Pila";
import { Texto } from "../../../../../../../ui/primitivas/Texto";
import { AvisoDeGuardado } from "../../../../../../../ui/patrones/AvisoDeGuardado.cliente";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { seGuardo } from "../../../../../../../ui/patrones/guardado";
import { clasificarProductoAccion } from "../../../../acciones-de-clasificacion";
import { cambiarLaFormaDeVentaAccion } from "../../../../acciones-de-forma-de-venta";
import { camposDeProductoPorModulo } from "../../../../../../../servidor/permisos-de-la-persona";
import { cambiarLaClaseDelProductoAccion } from "../../../../acciones-de-clase-de-producto";
import { cambiarElEstadoDelProductoAccion } from "../../../../acciones-de-estado-de-producto";
import { ocultarOMostrarAccion } from "../../../../acciones-de-ocultar";
import { guardarFichaAccion } from "../../../../acciones-de-productos";

type PropsDePagina = Readonly<{
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

/** Por qué no se puede (con el nombre del permiso que falta), o `null`. */
async function motivoSinPermiso(
  contexto: Parameters<typeof ofertaConNombreDelPermiso>[0],
  accion: Parameters<typeof ofertaConNombreDelPermiso>[1],
) {
  const oferta = await ofertaConNombreDelPermiso(contexto, accion);
  return oferta.permitida ? null : oferta.motivo;
}

/** El estado de una casilla de control y, si el permiso no alcanza, el motivo que nombra cuál pedir. Ocultar no es autorizar: guardar vuelve a pasar por el guard. */
async function casillaDeControl(
  contexto: Parameters<typeof ofertaConNombreDelPermiso>[0],
  marcada: boolean,
  accion: Parameters<typeof ofertaConNombreDelPermiso>[1],
) {
  const oferta = await ofertaConNombreDelPermiso(contexto, accion);
  return oferta.permitida
    ? { marcada, puedeCambiar: true, motivo: null }
    : { marcada, puedeCambiar: false, motivo: oferta.motivo };
}

// `/catalogo/productos/[id]`: los datos de un producto (maqueta `productos.html`, solapa «Datos», 12/11/2026). El id de la dirección es lo único que viene del navegador: se busca entre
// los productos de la empresa; uno que no está ahí (ajeno, inexistente, mal escrito) sale como el genérico y no dice cuál de los casos es. La acción lleva la versión que se vio; si
// otra persona guardó antes, el servidor rechaza. Se llega desde la lista de productos (el nombre de cada tarjeta enlaza acá). El permiso (`productos.ver`) y el módulo en desarrollo los decide la consulta.
// Desactivar y reactivar (CAT-C1): un botón con la marca «Desactivado»; el estado que se quiere lo liga la página con `.bind` y el permiso y las condiciones (existencia, conteo abierto) los decide el servidor.
// Al guardar vuelve acá con `?guardado=1` y se ve «Guardado» una vez (`ui/patrones/guardado.ts`).
// Debajo, la tarjeta de visibilidad (A15, «Ocultar»): solo si se pudo leer dónde está oculto (la consulta pide `vidrieras.ver` y el módulo `vidriera` activo; si no, la ficha sigue sin ella).
export default async function PaginaDeLaFichaDeUnProducto({ params, searchParams }: PropsDePagina) {
  const { id } = await params;
  const guardado = seGuardo(await searchParams);
  return pantallaDeOperacion({ titulo: "catalogo.lista.titulo" }, async ({ contexto }) => {
    const respuesta = await cargarLaFicha(contexto, id);
    if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
    // «Se produce en tanda» (PRO-A): el elaborado y el vendible ofrecen el tilde solo con la función «Producción» encendida; si no, la ficha queda como estaba.
    const conStockPropio =
      respuesta.dato.admiteStockPropio && (await produccionEncendida(contexto));
    const ficha = armarLaFicha(
      {
        ...respuesta.dato,
        admiteControlDeStock: respuesta.dato.admiteControlDeStock || conStockPropio,
      },
      {},
      await camposDeProductoPorModulo(contexto),
    );
    const puedeEditar = await puedeEditarProductos(contexto);
    // «Cambiar clase» (vendible <-> reventa): solo en un producto activo que se vende; el permiso apaga el botón y las condiciones las decide el servidor al pedirlo.
    const claseDelProducto = armarLaClaseDelProducto(respuesta.dato.claseAlCambiar, puedeEditar);
    // La clasificación comercial (A14) reemplaza al campo suelto «Categoría» (dueño, 12/11/2026): una sección propia debajo de los datos, con su hoja «Cambiar».
    const clasificacion = await cargarLaClasificacionDelProducto(contexto, ficha.id);
    const oculto = await cargarLaVisibilidad(contexto, ficha.id);
    // El tilde «Se controla el stock» (PR-3): solo si la clase se controla, el producto está activo y se pudo leer (módulo `stock` activo, `stock.ver`); si no, no se dibuja nada.
    const control =
      respuesta.dato.admiteControlDeStock || conStockPropio
        ? await cargarElControlDeStock(contexto, ficha.id)
        : null;
    const controlVisto = control?.ok === true ? control.dato.controlado : null;
    // «Controlar por lote»: solo con el stock ya controlado, y con la función `lotes` encendida o el control ya puesto (para poder sacarlo).
    const loteVisto =
      control?.ok === true &&
      control.dato.controlado &&
      (control.dato.porLote || (await lotesEncendidos(contexto)))
        ? control.dato.porLote
        : null;
    // Una casilla apagada por permiso dice cuál falta (DEC-PAN-138); la del lote pide el permiso de la dirección en la que se cambiaría.
    const controlDeStock =
      controlVisto === null
        ? null
        : await casillaDeControl(
            contexto,
            controlVisto,
            controlVisto ? "articulos.dejar_de_controlar" : "articulos.controlar",
          );
    const controlDeLote =
      loteVisto === null
        ? null
        : await casillaDeControl(
            contexto,
            loteVisto,
            loteVisto ? "lotes.dejar_de_controlar" : "lotes.controlar",
          );
    // La franja de stock propio (TP-4 y TP-5): con el control encendido, la existencia propia; apagado, que descuenta sus ingredientes. Sin lectura, sin franja.
    const existenciaPropia =
      conStockPropio && controlVisto === true
        ? await cargarLaExistenciaPropia(contexto, {
            productoId: ficha.id,
            nombre: respuesta.dato.nombre,
            unidadId: respuesta.dato.unidadBaseId,
          })
        : null;
    const franja =
      conStockPropio && controlVisto !== null
        ? armarLaFranjaDeStockPropio(
            controlVisto,
            existenciaPropia?.ok === true ? existenciaPropia.dato : null,
          )
        : null;
    return conTitulo(
      ficha.titulo,
      <Pila separacion={5}>
        {guardado ? <AvisoDeGuardado texto={texto({}, "catalogo.ficha.guardada")} /> : null}
        <FormularioDeFichaDeProducto
          key={`${ficha.id}-${String(ficha.version)}-${String(controlVisto)}-${String(loteVisto)}`}
          ficha={ficha}
          accion={guardarFichaAccion.bind(
            null,
            ficha.id,
            ficha.version,
            // Solo viaja lo que la casilla deja cambiar: una apagada no manda nada.
            controlDeStock?.puedeCambiar === true ? controlVisto : null,
            controlDeLote?.puedeCambiar === true ? loteVisto : null,
          )}
          controlDeStock={controlDeStock}
          controlDeLote={controlDeLote}
          puedeGuardar={puedeEditar}
          motivoDeGuardar={
            puedeEditar ? null : await motivoSinPermiso(contexto, "productos.editar")
          }
        />
        {franja === null ? null : <Texto variante="suave">{franja}</Texto>}
        {clasificacion.ok ? (
          <ClasificacionDelProducto
            clasificacion={armarLaClasificacionDelProducto(clasificacion.dato)}
            accion={clasificarProductoAccion}
            puedeCambiar={puedeEditar}
          />
        ) : (
          <ErrorDelDetalle error={clasificacion.error} />
        )}
        {oculto.ok ? (
          <VisibilidadDeLaFichaDeProducto
            filas={armarLaVisibilidad(oculto.dato, {
              local: await puedeOcultarEnElLocal(contexto),
              empresa: await puedeOcultarEnLaEmpresa(contexto),
            })}
            acciones={{
              LOCAL: ocultarOMostrarAccion.bind(
                null,
                ficha.id,
                "LOCAL",
                !(oculto.dato.local ?? false),
              ),
              EMPRESA: ocultarOMostrarAccion.bind(null, ficha.id, "EMPRESA", !oculto.dato.empresa),
            }}
          />
        ) : null}
        {/* «Cómo se vende» (solo fracciones): solo en un producto activo que se vende por unidad y con la función de fracciones encendida en el plan; poner fracciones vuelve a exigirla en el servidor. */}
        {respuesta.dato.admiteFracciones && (await fraccionesEncendidas(contexto)) ? (
          <FormaDeVentaDeLaFichaDeProducto
            forma={armarLaFormaDeVenta(
              respuesta.dato.porcionesPermitidas,
              respuesta.dato.porcionesOfrecidas,
              puedeEditar,
            )}
            paso={rotuloDelPaso(respuesta.dato.porcionesOfrecidas)}
            accion={cambiarLaFormaDeVentaAccion.bind(null, ficha.id, ficha.version)}
          />
        ) : null}
        {claseDelProducto === null ? null : (
          <ClaseDeLaFichaDeProducto
            clase={claseDelProducto}
            accion={cambiarLaClaseDelProductoAccion.bind(
              null,
              ficha.id,
              claseDelProducto.claseNueva,
              ficha.version,
            )}
          />
        )}
        <EstadoDeLaFichaDeProducto
          estado={armarElEstadoDelProducto(
            respuesta.dato.activo,
            await puedeCambiarElEstadoDelProducto(contexto, respuesta.dato.activo),
          )}
          accion={cambiarElEstadoDelProductoAccion.bind(null, ficha.id, !respuesta.dato.activo)}
        />
        {/* La solapa «Precios» (maqueta `productos.html`): solo para lo que se vende, que es lo único que tiene precio; su página vuelve a decidir con la consulta. */}
        {respuesta.dato.seVende ? (
          <EnlaceDeAccion href={rutaDeLosPrecios(ficha.id)} variante="secundaria">
            {texto({}, "catalogo.ficha.precios")}
          </EnlaceDeAccion>
        ) : null}
        {/* La solapa «Opciones» (A13): solo para lo que se vende, que es lo único que tiene opciones. */}
        {respuesta.dato.seVende ? (
          <EnlaceDeAccion href={rutaDeLasOpciones(ficha.id)} variante="secundaria">
            {texto({}, "catalogo.ficha.opciones")}
          </EnlaceDeAccion>
        ) : null}
        {/* La solapa «Cómo se compra» (T0): solo para lo que se compra, que es lo único que tiene presentaciones. */}
        {respuesta.dato.seCompra ? (
          <EnlaceDeAccion href={rutaDeLaCompraDelProducto(ficha.id)} variante="secundaria">
            {texto({}, "compras.compra.como_se_compra")}
          </EnlaceDeAccion>
        ) : null}
      </Pila>,
    );
  });
}
