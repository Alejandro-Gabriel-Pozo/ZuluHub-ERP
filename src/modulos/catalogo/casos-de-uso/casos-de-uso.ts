import { armarCambiarNombreEnLaFamilia } from "./nombre-en-la-familia";
import { armarCambiarClaseDeProducto } from "./cambiar-clase-de-producto";
import { armarCambiarFormaDeVenta } from "./cambiar-forma-de-venta";
import { armarCambiarPrecio } from "./cambiar-precio";
import type { DependenciasDeCatalogo } from "./contrato";
import {
  armarCrearNodoDeClasificacion,
  armarDesactivarNodoDeClasificacion,
  armarMoverNodoDeClasificacion,
  armarReactivarNodoDeClasificacion,
  armarRenombrarNodoDeClasificacion,
} from "./clasificacion";
import { armarClasificarProducto } from "./clasificar-producto";
import { armarCopiarOpciones } from "./copiar-opciones";
import { armarCrearProducto, armarCrearProductoRapido } from "./crear-producto";
import type { DECLARACIONES } from "./declaraciones";
import { armarEditarOpciones } from "./editar-opciones";
import { armarEditarFotoDeProducto } from "./editar-foto-de-producto";
import {
  armarDesactivarProducto,
  armarEditarProducto,
  armarReactivarProducto,
} from "./editar-producto";
import {
  armarAgregarProductoAFamilia,
  armarCrearFamilia,
  armarEditarFamilia,
  armarQuitarProductoDeFamilia,
} from "./familias";
import {
  armarCrearFichaDeOpcion,
  armarEditarFichaDeOpcion,
  armarVincularFichaDeOpcion,
} from "./fichas-de-opcion";
import { armarMarcarGrupoEnLaGuia } from "./grupo-en-la-guia";
import { armarGuardarGrupoDeOpciones } from "./guardar-grupo-de-opciones";
import { armarDeclararCuentaDeImagen } from "./declarar-cuenta-de-imagen";
import { armarGuardarCartaPublica } from "./guardar-carta-publica";
import { armarRetirarCuentaDeImagen } from "./retirar-cuenta-de-imagen";
import { armarGuardarConsumoDeGrupo } from "./guardar-consumo";
import { armarDestacarRenglon, armarOrdenarRenglonesDeSeccion } from "./orden-de-carta";
import { armarNoOfrecerHoy } from "./no-ofrecer-hoy";
import { armarOcultarProducto } from "./ocultar-producto";
import { armarReordenarSeccionesDeCarta } from "./reordenar-secciones";
import { armarCrearPresentacion, armarEditarPresentacion } from "./presentaciones";
import {
  armarCrearSeccionDeCarta,
  armarDesactivarSeccionDeCarta,
  armarEditarSeccionDeCarta,
  armarReactivarSeccionDeCarta,
} from "./secciones";

/**
 * Los casos de uso del catálogo (E2 mínimo), listos para que la composición los ofrezca. El `satisfies` exige que sean EXACTAMENTE los que
 * declara `DECLARACIONES` (qué acción exige cada uno y cómo se repite): uno nuevo sin declarar, o una declaración sin caso de uso, no compila.
 */
export function crearCasosDeUsoDeCatalogo(dependencias: DependenciasDeCatalogo) {
  return {
    crearProducto: armarCrearProducto(dependencias),
    crearProductoRapido: armarCrearProductoRapido(dependencias),
    editarProducto: armarEditarProducto(dependencias),
    editarFotoDeProducto: armarEditarFotoDeProducto(dependencias),
    desactivarProducto: armarDesactivarProducto(dependencias),
    reactivarProducto: armarReactivarProducto(dependencias),
    cambiarClaseDeProducto: armarCambiarClaseDeProducto(dependencias),
    cambiarFormaDeVenta: armarCambiarFormaDeVenta(dependencias),
    cambiarPrecio: armarCambiarPrecio(dependencias),
    editarOpciones: armarEditarOpciones(dependencias),
    guardarConsumoDeGrupo: armarGuardarConsumoDeGrupo(dependencias),
    copiarOpciones: armarCopiarOpciones(dependencias),
    crearFichaDeOpcion: armarCrearFichaDeOpcion(dependencias),
    editarFichaDeOpcion: armarEditarFichaDeOpcion(dependencias),
    vincularFichaDeOpcion: armarVincularFichaDeOpcion(dependencias),
    marcarGrupoEnLaGuia: armarMarcarGrupoEnLaGuia(dependencias),
    guardarGrupoDeOpciones: armarGuardarGrupoDeOpciones(dependencias),
    crearPresentacion: armarCrearPresentacion(dependencias),
    editarPresentacion: armarEditarPresentacion(dependencias),
    crearSeccionDeCarta: armarCrearSeccionDeCarta(dependencias),
    editarSeccionDeCarta: armarEditarSeccionDeCarta(dependencias),
    desactivarSeccionDeCarta: armarDesactivarSeccionDeCarta(dependencias),
    reactivarSeccionDeCarta: armarReactivarSeccionDeCarta(dependencias),
    reordenarSeccionesDeCarta: armarReordenarSeccionesDeCarta(dependencias),
    clasificarProducto: armarClasificarProducto(dependencias),
    crearNodoDeClasificacion: armarCrearNodoDeClasificacion(dependencias),
    renombrarNodoDeClasificacion: armarRenombrarNodoDeClasificacion(dependencias),
    moverNodoDeClasificacion: armarMoverNodoDeClasificacion(dependencias),
    desactivarNodoDeClasificacion: armarDesactivarNodoDeClasificacion(dependencias),
    reactivarNodoDeClasificacion: armarReactivarNodoDeClasificacion(dependencias),
    guardarCartaPublica: armarGuardarCartaPublica(dependencias),
    declararCuentaDeImagen: armarDeclararCuentaDeImagen(dependencias),
    retirarCuentaDeImagen: armarRetirarCuentaDeImagen(dependencias),
    ocultarProducto: armarOcultarProducto(dependencias),
    noOfrecerHoy: armarNoOfrecerHoy(dependencias),
    crearFamilia: armarCrearFamilia(dependencias),
    editarFamilia: armarEditarFamilia(dependencias),
    agregarProductoAFamilia: armarAgregarProductoAFamilia(dependencias),
    quitarProductoDeFamilia: armarQuitarProductoDeFamilia(dependencias),
    cambiarNombreEnLaFamilia: armarCambiarNombreEnLaFamilia(dependencias),
    ordenarRenglonesDeSeccion: armarOrdenarRenglonesDeSeccion(dependencias),
    destacarRenglon: armarDestacarRenglon(dependencias),
  } satisfies Record<keyof typeof DECLARACIONES, unknown>;
}

export type CasosDeUsoDeCatalogo = ReturnType<typeof crearCasosDeUsoDeCatalogo>;
