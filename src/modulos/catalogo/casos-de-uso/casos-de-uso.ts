import { armarCambiarNombreEnLaFamilia } from "./nombre-en-la-familia";
import { armarCambiarClaseDeProducto } from "./cambiar-clase-de-producto";
import { armarCambiarFormaDeVenta } from "./cambiar-forma-de-venta";
import { armarCambiarPrecio } from "./cambiar-precio";
import {
  armarCrearConjunto,
  armarGuardarConjunto,
  armarPausarConjunto,
  armarReactivarConjunto,
} from "./conjuntos";
import { armarCambiarSaleEnLaCarta } from "./conjunto-en-la-carta";
import type { DependenciasDeCatalogo } from "./contrato";
import {
  armarCrearNodoDeClasificacion,
  armarDesactivarNodoDeClasificacion,
  armarMoverNodoDeClasificacion,
  armarReactivarNodoDeClasificacion,
  armarRenombrarNodoDeClasificacion,
} from "./clasificacion";
import { armarAsignarCodigosDeProducto } from "./asignar-codigos-de-producto";
import { armarClasificarProducto } from "./clasificar-producto";
import { armarCopiarOpciones } from "./copiar-opciones";
import { armarCrearProducto, armarCrearProductoRapido } from "./crear-producto";
import type { DECLARACIONES } from "./declaraciones";
import { armarEditarOpciones } from "./editar-opciones";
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
import { armarRetirarCuentaDeImagen } from "./retirar-cuenta-de-imagen";
import { armarGuardarConsumoDeGrupo } from "./guardar-consumo";
import { armarNoOfrecerHoy } from "./no-ofrecer-hoy";
import { armarCrearPresentacion, armarEditarPresentacion } from "./presentaciones";

/**
 * Los casos de uso del catálogo (E2 mínimo), listos para que la composición los ofrezca. El `satisfies` exige que sean EXACTAMENTE los que
 * declara `DECLARACIONES` (qué acción exige cada uno y cómo se repite): uno nuevo sin declarar, o una declaración sin caso de uso, no compila.
 */
export function crearCasosDeUsoDeCatalogo(dependencias: DependenciasDeCatalogo) {
  return {
    crearProducto: armarCrearProducto(dependencias),
    crearProductoRapido: armarCrearProductoRapido(dependencias),
    editarProducto: armarEditarProducto(dependencias),
    asignarCodigosDeProducto: armarAsignarCodigosDeProducto(dependencias),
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
    clasificarProducto: armarClasificarProducto(dependencias),
    crearNodoDeClasificacion: armarCrearNodoDeClasificacion(dependencias),
    renombrarNodoDeClasificacion: armarRenombrarNodoDeClasificacion(dependencias),
    moverNodoDeClasificacion: armarMoverNodoDeClasificacion(dependencias),
    desactivarNodoDeClasificacion: armarDesactivarNodoDeClasificacion(dependencias),
    reactivarNodoDeClasificacion: armarReactivarNodoDeClasificacion(dependencias),
    declararCuentaDeImagen: armarDeclararCuentaDeImagen(dependencias),
    retirarCuentaDeImagen: armarRetirarCuentaDeImagen(dependencias),
    noOfrecerHoy: armarNoOfrecerHoy(dependencias),
    crearFamilia: armarCrearFamilia(dependencias),
    editarFamilia: armarEditarFamilia(dependencias),
    agregarProductoAFamilia: armarAgregarProductoAFamilia(dependencias),
    quitarProductoDeFamilia: armarQuitarProductoDeFamilia(dependencias),
    cambiarNombreEnLaFamilia: armarCambiarNombreEnLaFamilia(dependencias),
    crearConjunto: armarCrearConjunto(dependencias),
    guardarConjunto: armarGuardarConjunto(dependencias),
    pausarConjunto: armarPausarConjunto(dependencias),
    reactivarConjunto: armarReactivarConjunto(dependencias),
    cambiarSaleEnLaCarta: armarCambiarSaleEnLaCarta(dependencias),
  } satisfies Record<keyof typeof DECLARACIONES, unknown>;
}

export type CasosDeUsoDeCatalogo = ReturnType<typeof crearCasosDeUsoDeCatalogo>;
