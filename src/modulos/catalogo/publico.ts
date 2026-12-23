/**
 * Entrada pública del módulo de catálogo (ADR-001; E2 mínimo): los demás módulos (ventas, la carta, el facturador) solo importan de acá.
 */
export { DECLARACIONES as DECLARACIONES_DE_CATALOGO } from "./casos-de-uso/declaraciones";
export { DECLARACIONES_DE_CONSULTAS as DECLARACIONES_DE_CONSULTAS_DE_CATALOGO } from "./consultas/declaraciones";
export { crearCasosDeUsoDeCatalogo, type CasosDeUsoDeCatalogo } from "./casos-de-uso/casos-de-uso";
export { crearConsultasDeCatalogo, type ConsultasDeCatalogo } from "./consultas/consultas";
export type { GrupoDeVistaPrevia } from "./consultas/consultas-de-copia-de-opciones";
export type {
  EntradaDeListarPromociones,
  LugarDeLaPromocion,
  PaginaDePromociones,
  PlatoDeLaPromocion,
  PromocionDeLaLista,
  PromocionParaVer,
  SaleEnLaCartaDeUnaPromocion,
} from "./consultas/consultas-de-promociones";
export type { PresentacionesDelProducto } from "./consultas/consultas-de-presentaciones";
export type {
  EstadoDeProducto,
  FichaDeProducto,
  GrupoDeFicha,
  OpcionDeFicha,
  PaginaDeProductos,
  SeccionParaGestionar,
  PreciosDelProducto,
  PrecioDeLista,
  ProductoDeLista,
} from "./consultas/consultas";
export { comoPrefijo } from "./persistencia/como-prefijo";
/**
 * La traducción de una restricción de la base a un error de negocio del catálogo (ADR-004), para quien compone un `…EnTx` de este módulo con
 * el de otro en una misma transacción (como `editarProductoEnTx` con `editarSeccionDeCartaDeProductoEnTx` de carta, en `ficha-de-producto-web.ts`):
 * cada `armarX` ya la aplica sola al salir de SU transacción; esto es para cuando la transacción la abre la composición.
 */
export { traducir as traducirErroresDeCatalogo } from "./casos-de-uso/comun";
export {
  cotizarParaVender,
  tienePrecioParaLaCartaEnSucursal,
  type CotizacionParaVender,
  type EntradaDeCotizarParaVender,
} from "./casos-de-uso/cotizar-para-vender";
// E8 §3.4: la línea de un combo (promoción) se fija con este puerto, no con `cotizarParaVender`.
export {
  cotizarConjunto,
  type CotizacionDeConjunto,
  type EntradaDeCotizarConjunto,
  type ErrorDeCotizarConjunto,
  type UnidadCotizada,
} from "./casos-de-uso/cotizar-conjunto";
export { eleccionesDeUnaLineaSellada } from "./dominio/eleccion-de-conjunto";
export { huellaDeLineaDeConjunto } from "./dominio/huella-de-conjunto";
// Cuántos productos saldrían en la carta de una sucursal: es del catálogo (lee sus repositorios) y lo usan tanto su propia consulta como `guardarCartaPublica`, del módulo carta.
export {
  visibilidadDeLaCarta,
  type VisibilidadDeLaCarta,
} from "./casos-de-uso/visibilidad-de-la-carta";
export type { ClasificacionDelRenglon } from "./dominio/cotizar";
export type {
  DependenciasDeCatalogo,
  DependenciasDeConsultasDeCatalogo,
  LecturaDeEstados,
  LecturasDeCatalogo,
  TxDeCatalogo,
  TxDeConsultasDeCatalogo,
} from "./casos-de-uso/contrato";
export type { ErrorDeCatalogo } from "./casos-de-uso/errores";
export type {
  EntradaDeCrearProducto,
  EntradaDeCrearProductoRapido,
  SalidaDeCrearProducto,
} from "./casos-de-uso/crear-producto";
export { editarProductoEnTx } from "./casos-de-uso/editar-producto";
export type {
  EntradaDeAsignarCodigosDeProducto,
  SalidaDeAsignarCodigosDeProducto,
} from "./casos-de-uso/asignar-codigos-de-producto";
export {
  MAXIMO_DE_FILAS_POR_LOTE as MAXIMO_DE_CODIGOS_POR_LOTE,
  type FilaDeCodigo,
  type ResultadoDeFila as ResultadoDeCodigoDeProducto,
} from "./dominio/codigos-masivos";
export type {
  EntradaDeEditarProducto,
  SalidaDeEditarProducto,
  SalidaDeCambiarActivo,
} from "./casos-de-uso/editar-producto";
export type { EntradaDeCambiarPrecio, SalidaDeCambiarPrecio } from "./casos-de-uso/cambiar-precio";
export type {
  EntradaDeCambiarClaseDeProducto,
  SalidaDeCambiarClaseDeProducto,
} from "./casos-de-uso/cambiar-clase-de-producto";
export type {
  EntradaDeCambiarFormaDeVenta,
  SalidaDeCambiarFormaDeVenta,
} from "./casos-de-uso/cambiar-forma-de-venta";
export type {
  EntradaDeEditarOpciones,
  SalidaDeEditarOpciones,
} from "./casos-de-uso/editar-opciones";
export type {
  EntradaDeGuardarConsumoDeGrupo,
  SalidaDeGuardarConsumoDeGrupo,
} from "./casos-de-uso/guardar-consumo";
export type {
  EntradaDeCopiarOpciones,
  SalidaDeCopiarOpciones,
} from "./casos-de-uso/copiar-opciones";
export type {
  EntradaDeAgregarProductoAFamilia,
  EntradaDeCambiarMiembroDeFamilia,
  EntradaDeCrearFamilia,
  EntradaDeEditarFamilia,
  SalidaDeCambiarMiembroDeFamilia,
  SalidaDeCrearFamilia,
  SalidaDeEditarFamilia,
} from "./casos-de-uso/familias";
export type {
  EntradaDeCambiarNombreEnLaFamilia,
  SalidaDeCambiarNombreEnLaFamilia,
} from "./casos-de-uso/nombre-en-la-familia";
export type {
  EntradaDeCrearFichaDeOpcion,
  EntradaDeEditarFichaDeOpcion,
  EntradaDeVincularFichaDeOpcion,
  SalidaDeCrearFichaDeOpcion,
  SalidaDeEditarFichaDeOpcion,
  SalidaDeVincularFichaDeOpcion,
} from "./casos-de-uso/fichas-de-opcion";
export type {
  EntradaDeMarcarGrupoEnLaGuia,
  SalidaDeMarcarGrupoEnLaGuia,
} from "./casos-de-uso/grupo-en-la-guia";
export type {
  EntradaDeGuardarGrupoDeOpciones,
  ErrorDeGuardarGrupoDeOpciones,
  OpcionAGuardar,
  SalidaDeGuardarGrupoDeOpciones,
} from "./casos-de-uso/guardar-grupo-de-opciones-contrato";
export type {
  FichaParaEditar,
  GrupoParaEditar,
  OpcionParaEditar,
  OpcionesParaLaPantalla,
} from "./consultas/opciones-para-la-pantalla-contrato";
export type { GrupoPedido, OpcionPedida } from "./dominio/opciones";
export type {
  InstantaneaDeProducto,
  ErrorDeCotizacion,
  OpcionCotizada,
  VarianteCotizada,
  OrigenDelPrecio,
  OrigenDelRecargo,
} from "./dominio/cotizar";
export type { ClaseDeUso } from "./dominio/clases";
export {
  CLASES_DE_USO,
  claseAlQueSeCambia,
  esClaseDeUso,
  puedeCambiarDeClase,
  seConsumeLaClase,
  seControlaStockLaClase,
  seProduceLaClase,
  admiteAlicuotaLaClase,
  vendeLaClase,
} from "./dominio/clases";
export type { AlcanceDePrecio, ErrorDeAlcanceDePrecio } from "./dominio/alcance-de-precio";
export { ALCANCES_DE_PRECIO, sucursalDelAlcanceDePrecio } from "./dominio/alcance-de-precio";
export { fraccionesAdmitidasEn, PORCIONES_PERMITIDAS } from "./dominio/porciones";
export type { FormaDeVenta } from "./dominio/forma-de-venta";
export { formaDeVentaDelPiloto } from "./dominio/forma-de-venta";
export type { FilaDePrecio, Producto } from "./dominio/modelo";
export { claveDeNombre } from "../../primitivas/texto/nombre-de-producto";
export { validarFotoDeProducto, type FichaValida } from "./dominio/producto";
export { tienePrecioParaLaCarta } from "./dominio/cotizar";
export type {
  ProductoId,
  OpcionId,
  VersionDeOpcionId,
  PrecioDeVentaId,
  SeccionDeCartaId,
  GrupoDeEleccionesId,
  CopiaDeOpcionesId,
} from "./dominio/identificadores";
// Para la carta (ocultar-producto, secciones y orden de carta: T2 y T-carta): el id y la validación de forma son del catálogo, el resto de la regla no.
export { esUuid, productoId, seccionDeCartaId, cartaPublicaId } from "./dominio/identificadores";
export {
  renglonesDeSeccion,
  renglonesEnSuOrden,
  validarOrdenPedido,
  type Renglon,
  type TipoDeRenglon,
  type ErrorDeOrdenPedido,
} from "./dominio/renglones-de-seccion";
export type { ModoDeOrden } from "./persistencia/repositorio-de-orden-de-carta";
export {
  COLUMNAS_DE_CATALOGO,
  ERRORES_DE_CATALOGO_POR_RESTRICCION,
  type CatalogoDb,
} from "./persistencia/esquema";
export {
  crearRepositorioDeProductos,
  type RepositorioDeProductos,
  type SeccionDeCarta,
} from "./persistencia/repositorio-de-productos";
export {
  crearRepositorioDeConjuntos,
  type RepositorioDeConjuntos,
} from "./persistencia/repositorio-de-conjuntos";
export {
  crearRepositorioDeOpciones,
  type RepositorioDeOpciones,
} from "./persistencia/repositorio-de-opciones";
export {
  crearRepositorioDePrecios,
  type RepositorioDePrecios,
} from "./persistencia/repositorio-de-precios";

// La carta pública y el botón «Ocultar» (carta real §3.2 y §3.2b): el dato es del catálogo; los casos de uso (T2) y el adaptador de lectura (T3) los leen por estos tipos.
export type {
  CartaPublica,
  Disponibilidad,
  EstadoDeCarta,
  RedesDeCarta,
} from "./dominio/carta-publica";
export { ocultoPor } from "./dominio/carta-publica";
export type { CartaPublicaId } from "./dominio/identificadores";
export {
  crearRepositorioDeCartas,
  type AltaDeCartaPublica,
  type CambiosDeCartaPublica,
  type RepositorioDeCartas,
} from "./persistencia/repositorio-de-cartas";
export {
  asegurarCuentaDeImagen,
  type ErrorDeAsegurarCuentaDeImagen,
  type TxParaAsegurarCuentaDeImagen,
} from "./casos-de-uso/asegurar-cuenta-de-imagen";
export { ERRORES_DE_CUENTAS_DE_IMAGEN_POR_RESTRICCION } from "./persistencia/esquema-de-cuentas-de-imagen";
export {
  crearRepositorioDeCuentasDeImagen,
  type AltaDeCuentaDeImagen,
  type RepositorioDeCuentasDeImagen,
} from "./persistencia/repositorio-de-cuentas-de-imagen";
export type {
  CartaLeida,
  GrupoLeido,
  OpcionLeida,
  PrecioLeido,
  ProductoLeido,
} from "./dominio/carta-publicada";
export { armarVidrieraPublicada } from "./dominio/carta-publicada";
export { listaDePreciosParaLaCarta } from "./dominio/precio-de-un-plato";
export type { PlatosDeLaCartaLeidos } from "./consultas/consultas-de-carta";
export {
  crearLecturaPublicaDeCartas,
  type LecturaPublicaDeCartas,
  type PublicoDeCartaDb,
} from "./persistencia/lector-publico-de-carta";
export { crearLectorDeCarta, type LectorDeCarta } from "./persistencia/lector-de-carta";
export {
  logoParaImprimirDeLaSucursal,
  type PiezasDelLogoParaImprimir,
} from "./consultas/logo-para-imprimir";
export {
  crearRepositorioDeFamilias,
  type Familia,
  type MiembroDeFamilia,
  type RepositorioDeFamilias,
} from "./persistencia/repositorio-de-familias";
export {
  crearRepositorioDeFichasDeOpcion,
  type FichaConUso,
  type FichaDeOpcion,
  type RepositorioDeFichasDeOpcion,
  type VinculoDeOpcion,
} from "./persistencia/repositorio-de-fichas-de-opcion";
export {
  crearRepositorioDeSecciones,
  type RepositorioDeSecciones,
} from "./persistencia/repositorio-de-secciones";
export {
  crearRepositorioDeUnidades,
  type RepositorioDeUnidades,
  type UnidadDeMedida,
} from "./persistencia/repositorio-de-unidades";
export {
  crearRepositorioDeClasificacion,
  type NodoGuardado,
  type RepositorioDeClasificacion,
  type VinculoGuardado,
} from "./persistencia/repositorio-de-clasificacion";
export {
  crearRepositorioDeCodigos,
  type RepositorioDeCodigos,
} from "./persistencia/repositorio-de-codigos";
export {
  crearRepositorioDeConjuntoEnLaCarta,
  type RepositorioDeConjuntoEnLaCarta,
} from "./persistencia/repositorio-de-conjunto-en-la-carta";
export {
  crearRepositorioDeDisponibilidad,
  type FijarDisponibilidad,
  type RepositorioDeDisponibilidad,
} from "./persistencia/repositorio-de-disponibilidad";

export type { AlcanceDeExistencia, ExistenciasDelProducto } from "./casos-de-uso/contrato";
export type {
  EntradaDeDeclararCuentaDeImagen,
  SalidaDeDeclararCuentaDeImagen,
} from "./casos-de-uso/declarar-cuenta-de-imagen";
export type {
  EntradaDeRetirarCuentaDeImagen,
  SalidaDeRetirarCuentaDeImagen,
} from "./casos-de-uso/retirar-cuenta-de-imagen";
export type { CuentaDeImagenDeclarada } from "./dominio/cuenta-de-imagen";
export type {
  AlcanceDeNoOfrecer,
  EntradaDeNoOfrecerHoy,
  SalidaDeNoOfrecerHoy,
} from "./casos-de-uso/no-ofrecer-hoy";
export type { EntradaDeProductosParaVender } from "./consultas/consultas-para-vender";
export type {
  EntradaDeCrearConjunto,
  EntradaDeGuardarConjunto,
  SalidaDeCrearConjunto,
  SalidaDeGuardarConjunto,
} from "./casos-de-uso/conjuntos";
export type {
  ElegibleParaVender,
  GrupoParaElegir,
  LecturaDePromocionesParaVender,
  LugarParaVender,
  OpcionParaElegir,
  PromocionParaVender,
} from "./casos-de-uso/promociones-para-vender";
export { soltarLasFamiliasSinGrupo } from "./casos-de-uso/familias-del-pos";
export type {
  GrupoParaVender,
  MedidaParaVender,
  OpcionParaVender,
  PaginaParaVender,
  PrecioParaVender,
  ProductoParaVender,
} from "./casos-de-uso/productos-para-vender";
export type { CuentaDeImagenParaAdministrar } from "./consultas/consultas-de-cuentas-de-imagen";
export type {
  CartaParaAdministrar,
  ProductoFueraDeLaCarta,
  ProductoOcultoParaAdministrar,
  VistaDeCartaPublica,
} from "./consultas/consultas-de-carta";

export { insertarIdempotente } from "./persistencia/insertar-idempotente";
export {
  crearRepositoriosDeCatalogo,
  type RepositoriosDeCatalogo,
} from "./persistencia/repositorios-de-catalogo";
export type {
  ConsumoDeVersion,
  GrupoParaCostear,
  PrecioDeVentaParaStock,
  ProductoParaStock,
  ProductosParaStock,
} from "./lector-para-stock";
export { ivaEnPuntosDelProducto } from "./dominio/iva-del-producto";

// Presentaciones de compra de un producto (E9 §3.2, X5): el dato es del catálogo; compras lo lee por estos tipos y por el repositorio de la `Tx`.
export { CLASES_COMPRABLES, esClaseComprable } from "./dominio/clase-comprable";
export type {
  EntradaDeCrearPresentacion,
  EntradaDeEditarPresentacion,
  SalidaDeCrearPresentacion,
} from "./casos-de-uso/presentaciones";
export {
  crearRepositorioDePresentaciones,
  type PresentacionGuardada,
  type RepositorioDePresentaciones,
} from "./persistencia/repositorio-de-presentaciones";
