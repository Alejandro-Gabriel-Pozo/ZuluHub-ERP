/** Entrada pública del módulo de planes (ADR-001): su dominio puro (M2) y sus lecturas (M4). */
export {
  decidirActivacion,
  decidirDesactivacion,
  type ErrorDeActivacion,
  type ErrorDeDesactivacion,
  type ModuloParaActivar,
  type PedidoDeActivacion,
} from "./dominio/activacion";
export {
  decidirAjuste,
  type AjusteDecidido,
  type ErrorDeAjuste,
  type PedidoDeAjuste,
} from "./dominio/ajuste";
export {
  decidirAsignacion,
  type AsignacionDecidida,
  type AsignacionDePlan,
  type ErrorDeAsignacion,
  type OrigenDeAsignacion,
  type PedidoDeAsignacion,
  type VersionDeDestino,
} from "./dominio/asignacion";
export {
  decidirArrepentimiento,
  decidirCondiciones,
  sentidoDelCambio,
  type ErrorDeArrepentimiento,
  type PoliticaDeCambioDePlan,
  type SentidoDelCambioDePlan,
} from "./dominio/politica-de-cambio";

export {
  decidirAsignacionDePerfiles,
  decidirPublicacionDePerfil,
  MAXIMO_DE_PERFILES_POR_EMPRESA,
  type AsignacionDePerfiles,
  type ErrorAlDecidirAsignacion,
  type ErrorAlDecidirPublicacion,
  type PublicacionDePerfil,
} from "./dominio/perfiles";

// M4: lecturas de planes para los derechos de uso (solo lectura).
export {
  crearLecturaDeModulosActivados,
  crearLecturaDePlanes,
  interpretarAjustes,
  type AjusteGuardado,
  type AsignacionConVersion,
  type LecturaDeModulosActivados,
  type LecturaDePlanes,
} from "./persistencia/lecturas";
export type { PlanesDb } from "./persistencia/tablas";
export {
  ERRORES_DE_PLANES_POR_RESTRICCION,
  RESTRICCIONES_DE_DISPARADORES_DE_PLANES,
  type ErrorDePlanesPorRestriccion,
} from "./persistencia/esquema";
export { errorDePlanesDeRestriccion, traducirErroresDePlanes } from "./persistencia/traducir";

// M5: escritura de planes, asignaciones, ajustes y módulos de empresa por los casos de uso de plataforma.
export {
  COLUMNAS_DE_AJUSTE_DE_PERILLA,
  COLUMNAS_DE_MODULO_DE_EMPRESA,
  COLUMNAS_DE_PLAN,
  COLUMNAS_DE_PLAN_DE_TENANT,
  COLUMNAS_DE_VERSION_DE_PLAN,
} from "./persistencia/esquema";
export {
  crearRepositorioDePlanes,
  type AjusteCompleto,
  type AjustePorEscribir,
  type AsignacionBasica,
  type AsignacionGuardada,
  type AsignacionPorEscribir,
  type ContenidoDeVersionDePlanGuardable,
  type EstadoDePlan,
  type ModuloDeEmpresaGuardado,
  type PlanGuardado,
  type PublicacionPorEscribir,
  type RepositorioDePlanes,
  type TenantConLaVersionVigente,
  type VersionDePlanGuardada,
  type VersionPublicadaDePlan,
} from "./persistencia/repositorio-de-planes";
export type {
  ArrepentimientoGuardado,
  CondicionesGuardadas,
  PoliticaGuardada,
} from "./persistencia/repositorio-de-planes";
export type { PlanesDePlataformaDb } from "./persistencia/tablas";

// M6: lo que el alta de una empresa lee y escribe de planes y módulos (conexión de plataforma).
export {
  crearAsignacionesDePlanDelAlta,
  crearLecturaDeVersionesDePlanParaElAlta,
  crearModulosDeEmpresaDelAlta,
  type AsignacionDeAlta,
  type AsignacionesDePlanDelAlta,
  type LecturaDeVersionesDePlanParaElAlta,
  type ModulosDeEmpresaDelAlta,
  type PlanesDelAltaDb,
  type VersionDePlanAsignable,
} from "./persistencia/del-alta";
