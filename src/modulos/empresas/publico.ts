/** Entrada pública del módulo de empresas (ADR-001). */
export {
  TRANSICIONES_DE_EMPRESA,
  cambiarEstado,
  razonSocialValida,
  type CambioDeEstadoDeEmpresa,
  type Empresa,
  type ErrorDeEmpresa,
} from "./dominio/empresa";
export { datosDeJornada } from "./datos-de-jornada";
export type {
  ErrorDeGancho,
  ErrorDeGanchoAlDesactivar,
  GanchoAlDesactivarSucursal,
  GanchoDeSucursal,
  GanchosAlDesactivarSucursal,
  GanchosDeSucursal,
} from "./ganchos-de-sucursal";
export { DECLARACIONES as DECLARACIONES_DE_EMPRESAS } from "./casos-de-uso/declaraciones";
export { DECLARACIONES_DE_CONSULTAS as DECLARACIONES_DE_CONSULTAS_DE_EMPRESAS } from "./consultas/declaraciones";
export {
  type CambiosDeContacto,
  type ContactoDeSucursal,
  type ErrorDeContactoDeSucursal,
} from "./dominio/contacto-de-sucursal";
export {
  LARGO_MAXIMO_DEL_NOMBRE_DE_SUCURSAL,
  decidirAltaConNombreOcupado,
  decidirDesactivacion,
  decidirEdicion,
  decidirReactivacion,
  horaDeCorteValida,
  nombreDeSucursalValido,
  type DatosDeJornada,
  type DecisionDeAlta,
  type DecisionDeDesactivacion,
  type DecisionDeEdicion,
  type DecisionDeReactivacion,
  type ErrorDeHoraDeCorte,
  type ErrorDeNombreDeSucursal,
  type ErrorDeSucursal,
  type Sucursal,
} from "./dominio/sucursal";
export { crearCasosDeUsoDeEmpresas, type CasosDeUsoDeEmpresas } from "./casos-de-uso/casos-de-uso";
export type {
  DependenciasDeEmpresas,
  LecturaDeEstados,
  TxDeEmpresas,
} from "./casos-de-uso/contrato";
export { cargarEstadosDeLaEmpresa } from "./casos-de-uso/comun";
export type {
  EntradaDeCrearSucursal,
  ErrorAlCrearSucursal,
  SalidaDeCrearSucursal,
} from "./casos-de-uso/crear-sucursal";
export type {
  EntradaDeEditarSucursal,
  ErrorAlEditarSucursal,
  SalidaDeEditarSucursal,
} from "./casos-de-uso/editar-sucursal";
export type {
  EntradaDeDesactivarSucursal,
  ErrorAlDesactivarSucursal,
  SalidaDeDesactivarSucursal,
} from "./casos-de-uso/desactivar-sucursal";
export type {
  EntradaDeReactivarSucursal,
  ErrorAlReactivarSucursal,
  SalidaDeReactivarSucursal,
} from "./casos-de-uso/reactivar-sucursal";
export { crearConsultasDeEmpresas, type ConsultasDeEmpresas } from "./consultas/consultas";
export type {
  DependenciasDeConsultasDeEmpresas,
  TxDeConsultasDeEmpresas,
} from "./consultas/contrato";
export type {
  EntradaDeListarSucursales,
  ErrorAlListarSucursales,
} from "./consultas/listar-sucursales";
export type {
  EntradaDeFichaDeSucursal,
  ErrorAlPedirLaFichaDeSucursal,
} from "./consultas/ficha-de-sucursal";
export type { FichaDeSucursal, SucursalDeLista } from "./consultas/sucursales";
export type {
  ErrorAlPedirLosPermisosDelActor,
  PermisosDelActor,
} from "./consultas/permisos-del-actor";
export type {
  ErrorAlListarSucursalesElegibles,
  SucursalElegible,
} from "./consultas/sucursales-elegibles";
export {
  COLUMNAS_DE_EMPRESAS,
  ERRORES_DE_EMPRESAS_POR_RESTRICCION,
  crearRepositorioDeEmpresas,
  type AltaVencida,
  type EmpresaConCreadoEn,
  type EmpresasDb,
  type ErrorDeRepositorioDeEmpresas,
  type NuevaEmpresa,
  type RepositorioDeEmpresas,
} from "./persistencia/repositorios";
export {
  crearRepositorioDeSucursales,
  type AltaDeSucursal,
  type RepositorioDeSucursales,
} from "./persistencia/repositorio-de-sucursales";
export {
  crearRepositorioDeGrupos,
  type RepositorioDeGrupos,
} from "./persistencia/repositorio-de-grupos";
export type { GrupoDeSucursales } from "./dominio/grupo-de-sucursales";
export {
  crearCasosDeUsoDeGrupos,
  DECLARACIONES_DE_GRUPOS,
  type CasosDeUsoDeGrupos,
  type DependenciasDeGrupos,
  type TxDeGrupos,
} from "./casos-de-uso/grupos";
export type {
  EntradaDeCrearGrupo,
  EntradaDeDarDeBajaGrupo,
  EntradaDeEditarGrupo,
  ErrorDeCasoDeGrupo,
} from "./casos-de-uso/grupos";
export {
  crearLecturaDeSucursalBloqueada,
  type LecturaDeSucursalBloqueada,
} from "./persistencia/sucursal-bloqueada";
export {
  crearRepositorioDeInterruptores,
  type RepositorioDeInterruptores,
} from "./persistencia/repositorio-de-interruptores";
export {
  crearConfiguracionDeLaEmpresa,
  DECLARACIONES_DE_CONFIGURACION,
  type EntradaDeCambiarInterruptor,
  type InterruptorParaConfigurar,
} from "./configuracion/configuracion";
export {
  crearConsultasDeGrupos,
  DECLARACIONES_DE_CONSULTAS_DE_GRUPOS,
  type ConsultasDeGrupos,
  type ErrorAlListarGrupos,
  type GrupoVisible,
} from "./consultas/grupos";
