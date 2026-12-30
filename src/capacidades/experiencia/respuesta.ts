import type { EmpresaNoOpera } from "../../contexto/estados";
import { PARAMETROS_QUE_SON_POSICION, esPosicionPublica } from "./parametros-enteros";
import { parametrosDeclarados } from "./parametros-de-codigos";
import { precioDeVentaDesdeTexto } from "../../primitivas/dinero/precio-de-venta";
import type { MotivoDeRechazo } from "../permisos/guard";
import type { ClaveDeTexto } from "../vocabulario/catalogo";
import { texto } from "../vocabulario/vocabulario";
import { CLAVES_DE_ERRORES_DE_CAJA, type CodigoDeCaja } from "./respuesta-de-caja";
import { CLAVES_DE_ERRORES_DE_RECETAS, type CodigoDeReceta } from "./respuesta-de-recetas";
import {
  CLAVES_DE_ERRORES_DE_VENTA_SIN_EMISION,
  type CodigoDeVentaSinEmision,
} from "./respuesta-de-venta-sin-emision";
import { CLAVES_DE_ERRORES_DE_STOCK, type CodigoDeStock } from "./respuesta-de-stock";
import { CLAVES_DE_ERRORES_DE_CATALOGO, type CodigoDeCatalogo } from "./respuesta-de-catalogo";
import {
  CLAVES_DE_ERRORES_DE_PRODUCCION,
  type CodigoDeProduccion,
} from "./respuesta-de-produccion";
import { CLAVES_DE_ERRORES_DE_CIERRE, type CodigoDeCierre } from "./respuesta-de-cierre";
import { CLAVES_DE_ERRORES_DE_CLIENTES, type CodigoDeClientes } from "./respuesta-de-clientes";
import { CLAVES_DE_ERRORES_DE_COMPRAS, type CodigoDeCompras } from "./respuesta-de-compras";
import { CLAVES_DE_ERRORES_DE_RESERVAS, type CodigoDeReservas } from "./respuesta-de-reservas";
import { CLAVES_DE_ERRORES_DE_SALON, type CodigoDeSalon } from "./respuesta-de-salon";
import { CLAVES_DE_ERRORES_DE_VENTAS, type CodigoDeVentas } from "./respuesta-de-ventas";
import { CLAVES_DE_ERRORES_DE_USUARIOS, type CodigoDeUsuarios } from "./respuesta-de-usuarios";
import { CLAVES_DE_ERRORES_FISCALES, type CodigoFiscal } from "./respuesta-fiscal";

/**
 * El núcleo PURO del traductor único de respuestas (ADR-016): de cualquier resultado de un caso de uso, una
 * consulta o una excepción, lo ÚNICO que sale hacia la pantalla. Decide solo el QUÉ (qué código público es,
 * con qué texto y con qué presentación); la referencia `PD-…` y el registro del servidor son del borde
 * (`src/composicion/a-respuesta.ts`), que le pasa el azar y el registro como datos.
 *
 * Garantías (cada una con su prueba):
 *  - Un error inesperado, una excepción, `ConcurrenciaAgotada` o cualquier cosa que no se conoce sale SOLO
 *    como `ERROR_INTERNO` (o `NO_DISPONIBLE` si se pidió) con su referencia: el detalle (mensaje de la base,
 *    nombre de una restricción, pila) va al registro y NUNCA a la respuesta.
 *  - Un código de negocio o un motivo del guard sale con su código estable y la clave de su texto; los datos
 *    del error (ids de empresa, por ejemplo) no salen.
 *  - Todo código público tiene su clave de texto: `Record<CodigoPublico, …>` no compila si falta una, y los
 *    motivos del guard (`MotivoDeRechazo`) son parte de la unión, así que sumar un motivo obliga a sumarlo acá.
 */

/** Cómo se muestra el error (cada una es un patrón de la interfaz, [01] §6.3). */
export type Presentacion = "AVISO" | "POR_QUE_NO_PUEDO" | "SESION" | "INESPERADO";

/** Códigos de negocio que una pantalla de sesión y empresa puede recibir. Cada flujo nuevo suma los suyos. */
export type CodigoDeNegocio =
  | "ADJUNTOS_NO_DISPONIBLES"
  | "INVITACION_NO_ENCONTRADA"
  | "INVITACION_REVOCADA"
  | "INVITACION_NO_PENDIENTE"
  | "INVITACION_VENCIDA"
  | "INVITACION_DE_OTRO_EMAIL"
  | "INVITACION_SIN_SUCURSALES_ACTIVAS"
  | "ALTA_NO_PENDIENTE"
  | "PERSONA_SUSPENDIDA"
  | "PERSONA_DE_OTRO_USUARIO"
  | "USUARIO_DE_OTRA_PERSONA"
  | "YA_ES_MIEMBRO"
  | "ROL_DISTINTO_AL_ANTERIOR"
  | "EMPRESA_NO_OPERA"
  | "CORTE_CAMBIARIA_EL_DIA"
  | CodigoFiscal
  | CodigoDeCaja
  | CodigoDeCatalogo
  | CodigoDeProduccion
  | CodigoDeCierre
  | CodigoDeCompras
  | CodigoDeClientes
  | CodigoDeUsuarios
  | CodigoDeSalon
  | CodigoDeReservas
  | CodigoDeVentas
  | CodigoDeStock
  | CodigoDeReceta
  | CodigoDeVentaSinEmision;

export type CodigoPublico =
  CodigoDeNegocio | MotivoDeRechazo | "SESION_VENCIDA" | "ERROR_INTERNO" | "NO_DISPONIBLE";

type DefinicionDeCodigo = Readonly<{
  clave: ClaveDeTexto;
  presentacion: Presentacion;
  /** Para las rutas (route handlers) que responden con estado HTTP. */
  estadoHttp: 401 | 403 | 422 | 500 | 503;
}>;

const aviso = (clave: ClaveDeTexto): DefinicionDeCodigo => ({
  clave,
  presentacion: "AVISO",
  estadoHttp: 422,
});
/** Los avisos de un módulo: cada código con su texto (`<módulo>.error.*`). */
const avisosDe = <C extends string>(claves: Readonly<Record<C, ClaveDeTexto>>) =>
  Object.fromEntries(
    Object.entries(claves).map(([c, clave]) => [c, aviso(clave as ClaveDeTexto)]),
  ) as Readonly<Record<C, DefinicionDeCodigo>>;
const motivo = (clave: ClaveDeTexto, estadoHttp: 403 | 422 = 403): DefinicionDeCodigo => ({
  clave,
  presentacion: "POR_QUE_NO_PUEDO",
  estadoHttp,
});

/** Los códigos del facturador (`respuesta-fiscal.ts`): cada uno es un aviso con su texto `error.<código>`. */
const AVISOS_FISCALES = Object.fromEntries(
  Object.entries(CLAVES_DE_ERRORES_FISCALES).map(([codigo, clave]) => [codigo, aviso(clave)]),
) as Readonly<Record<CodigoFiscal, DefinicionDeCodigo>>;

/** Los códigos de la configuración de caja (`respuesta-de-caja.ts`): cada uno es un aviso con su texto `caja.error.*`. */
const AVISOS_DE_CAJA = Object.fromEntries(
  Object.entries(CLAVES_DE_ERRORES_DE_CAJA).map(([codigo, clave]) => [codigo, aviso(clave)]),
) as Readonly<Record<CodigoDeCaja, DefinicionDeCodigo>>;

/** Los códigos del directorio de clientes y proveedores (`respuesta-de-clientes.ts`): cada uno es un aviso con su texto `clientes.error.*`. */
const AVISOS_DE_CLIENTES = Object.fromEntries(
  Object.entries(CLAVES_DE_ERRORES_DE_CLIENTES).map(([codigo, clave]) => [codigo, aviso(clave)]),
) as Readonly<Record<CodigoDeClientes, DefinicionDeCodigo>>;

/** Los códigos de la pantalla «Usuarios» de Cuenta (`respuesta-de-usuarios.ts`): cada uno es un aviso con su texto `usuarios.error.*`. */
const AVISOS_DE_USUARIOS = Object.fromEntries(
  Object.entries(CLAVES_DE_ERRORES_DE_USUARIOS).map(([codigo, clave]) => [codigo, aviso(clave)]),
) as Readonly<Record<CodigoDeUsuarios, DefinicionDeCodigo>>;
/** Los códigos de compras N1 y N2 (`respuesta-de-compras.ts`): cada uno es un aviso con su texto `compras.error.*`. */
const AVISOS_DE_COMPRAS = Object.fromEntries(
  Object.entries(CLAVES_DE_ERRORES_DE_COMPRAS).map(([codigo, clave]) => [codigo, aviso(clave)]),
) as Readonly<Record<CodigoDeCompras, DefinicionDeCodigo>>;
/** Los códigos de la ficha de datos de un producto (`respuesta-de-catalogo.ts`): cada uno es un aviso con su texto (`catalogo.error.*`, salvo el del precio vigente, `catalogo.precio.vigente_ahora`). */
const AVISOS_DE_CATALOGO = Object.fromEntries(
  Object.entries(CLAVES_DE_ERRORES_DE_CATALOGO).map(([codigo, clave]) => [codigo, aviso(clave)]),
) as Readonly<Record<CodigoDeCatalogo, DefinicionDeCodigo>>;

/** Los códigos de las pantallas de producción (`respuesta-de-produccion.ts`): cada uno es un aviso con su texto ya aprobado. */
const AVISOS_DE_PRODUCCION = Object.fromEntries(
  Object.entries(CLAVES_DE_ERRORES_DE_PRODUCCION).map(([codigo, clave]) => [codigo, aviso(clave)]),
) as Readonly<Record<CodigoDeProduccion, DefinicionDeCodigo>>;

/** Los códigos de la pantalla del cierre del día (`respuesta-de-cierre.ts`): cada uno es un aviso con su texto (`cierre.error.*` o el genérico de caja). */
const AVISOS_DE_CIERRE = Object.fromEntries(
  Object.entries(CLAVES_DE_ERRORES_DE_CIERRE).map(([codigo, clave]) => [codigo, aviso(clave)]),
) as Readonly<Record<CodigoDeCierre, DefinicionDeCodigo>>;

/** Los códigos de las pantallas de stock (`respuesta-de-stock.ts`): cada uno es un aviso con su texto `stock.error.*`. */
const AVISOS_DE_STOCK = Object.fromEntries(
  Object.entries(CLAVES_DE_ERRORES_DE_STOCK).map(([codigo, clave]) => [codigo, aviso(clave)]),
) as Readonly<Record<CodigoDeStock, DefinicionDeCodigo>>;
/** Los códigos de la pantalla de Recetas (`respuesta-de-recetas.ts`): cada uno es un aviso con su texto `receta.error.*`. */
const AVISOS_DE_RECETAS = Object.fromEntries(
  Object.entries(CLAVES_DE_ERRORES_DE_RECETAS).map(([codigo, clave]) => [codigo, aviso(clave)]),
) as Readonly<Record<CodigoDeReceta, DefinicionDeCodigo>>;

/** Los códigos de «Comprobantes de venta cargados» (`respuesta-de-venta-sin-emision.ts`): cada uno es un aviso con su texto `ventas_cargadas.error.*`. */
const AVISOS_DE_VENTA_SIN_EMISION = Object.fromEntries(
  Object.entries(CLAVES_DE_ERRORES_DE_VENTA_SIN_EMISION).map(([codigo, clave]) => [
    codigo,
    aviso(clave),
  ]),
) as Readonly<Record<CodigoDeVentaSinEmision, DefinicionDeCodigo>>;

/** La tabla de los códigos públicos: código estable → clave del texto, presentación y estado HTTP. */
export const CODIGOS_PUBLICOS: Readonly<Record<CodigoPublico, DefinicionDeCodigo>> = Object.freeze({
  INVITACION_NO_ENCONTRADA: aviso("error.invitacion_no_encontrada"),
  INVITACION_REVOCADA: aviso("error.invitacion_revocada"),
  INVITACION_NO_PENDIENTE: aviso("error.invitacion_no_pendiente"),
  INVITACION_VENCIDA: aviso("error.invitacion_vencida"),
  INVITACION_DE_OTRO_EMAIL: aviso("error.invitacion_de_otro_email"),
  INVITACION_SIN_SUCURSALES_ACTIVAS: aviso("error.invitacion_sin_sucursales_activas"),
  ALTA_NO_PENDIENTE: aviso("error.alta_no_pendiente"),
  PERSONA_SUSPENDIDA: aviso("error.persona_suspendida"),
  PERSONA_DE_OTRO_USUARIO: aviso("error.persona_de_otro_usuario"),
  USUARIO_DE_OTRA_PERSONA: aviso("error.usuario_de_otra_persona"),
  YA_ES_MIEMBRO: aviso("error.ya_es_miembro"),
  ROL_DISTINTO_AL_ANTERIOR: aviso("error.rol_distinto_al_anterior"),
  EMPRESA_NO_OPERA: motivo("error.empresa_no_opera", 422),
  // «Contacto de la sucursal»: el corte nuevo cambiaría qué día es hoy (DEC-CAJ-172).
  CORTE_CAMBIARIA_EL_DIA: motivo("error.corte_cambiaria_el_dia", 422),
  ...AVISOS_FISCALES,
  ...AVISOS_DE_CAJA,
  ...AVISOS_DE_CATALOGO,
  ...AVISOS_DE_PRODUCCION,
  ...AVISOS_DE_CIERRE,
  ...AVISOS_DE_COMPRAS,
  ...AVISOS_DE_CLIENTES,
  ...AVISOS_DE_USUARIOS,
  ...avisosDe(CLAVES_DE_ERRORES_DE_SALON), // la pantalla «Mesas» (`respuesta-de-salon.ts`)
  ...avisosDe(CLAVES_DE_ERRORES_DE_RESERVAS), // las pantallas de Reservas (`respuesta-de-reservas.ts`)
  ADJUNTOS_NO_DISPONIBLES: aviso("error.adjuntos_no_disponibles"), // DEC-PAN-145
  ...avisosDe(CLAVES_DE_ERRORES_DE_VENTAS), // ventas (`respuesta-de-ventas.ts`)
  ...AVISOS_DE_STOCK,
  ...AVISOS_DE_RECETAS,
  ...AVISOS_DE_VENTA_SIN_EMISION,
  MODULO_EN_DESARROLLO: motivo("motivo.modulo_en_desarrollo"),
  MODULO_NO_ACTIVO: motivo("motivo.modulo_no_activo"),
  MODULO_EN_SOLO_LECTURA: motivo("motivo.modulo_en_solo_lectura"),
  SIN_CAPACIDAD: motivo("motivo.sin_capacidad"),
  SIN_PERMISO: motivo("motivo.sin_permiso"),
  SESION_VENCIDA: { clave: "error.sesion_vencida", presentacion: "SESION", estadoHttp: 401 },
  ERROR_INTERNO: { clave: "error.inesperado", presentacion: "INESPERADO", estadoHttp: 500 },
  NO_DISPONIBLE: { clave: "error.no_disponible", presentacion: "INESPERADO", estadoHttp: 503 },
});

/** El texto del estado de una empresa que no opera (`motivo.empresa.<estado>`), por el motivo que dio el dominio. */
const CLAVE_DE_EMPRESA_QUE_NO_OPERA: Readonly<Record<EmpresaNoOpera["motivo"], ClaveDeTexto>> =
  Object.freeze({
    EMPRESA_EN_ALTA: "motivo.empresa.empresa_en_alta",
    EMPRESA_SUSPENDIDA: "motivo.empresa.empresa_suspendida",
    EMPRESA_CANCELADA: "motivo.empresa.empresa_cancelada",
    EMPRESA_EN_BAJA: "motivo.empresa.empresa_en_baja",
    TENANT_SUSPENDIDO: "motivo.empresa.tenant_suspendido",
  });

/** Lo que sale hacia la pantalla cuando algo no salió bien. Solo datos públicos: nada interno. */
export type ErrorPublico = Readonly<{
  codigo: CodigoPublico;
  /** La clave del texto a mostrar (`texto(diccionario, clave)`): la marca cambia la redacción, no el código. */
  clave: ClaveDeTexto;
  presentacion: Presentacion;
  /** El campo del formulario al que se asocia el error, si el error lo trae y tiene la forma de un campo. */
  campo?: string;
  /** Los valores de los marcadores del texto (hoy, un importe decimal como texto): solo los que el código declara y con forma de decimal. */
  parametros?: Readonly<Record<string, string>>;
  /** `PD-…`: solo en los errores inesperados. Con ella soporte encuentra el registro del servidor. */
  referencia?: string;
}>;

export type Respuesta<T> =
  Readonly<{ ok: true; dato: T }> | Readonly<{ ok: false; error: ErrorPublico }>;

/** Un campo es un nombre corto de formulario (`email`, `empresa.cuit`): nunca un texto libre. */
const FORMA_DE_CAMPO = /^[a-z][A-Za-z0-9_]{0,63}(\.[a-z][A-Za-z0-9_]{0,63}){0,3}$/;

export type Clasificado =
  | Readonly<{
      tipo: "PUBLICO";
      codigo: CodigoPublico;
      campo?: string;
      clave?: ClaveDeTexto;
      parametros?: Readonly<Record<string, string>>;
    }>
  | Readonly<{ tipo: "INESPERADO"; detalle: string }>;

const esObjeto = (x: unknown): x is Readonly<Record<string, unknown>> =>
  typeof x === "object" && x !== null;

/** El genérico al que cae un código que exige parámetros y no los tiene válidos: nunca sale un texto con su marcador `{…}` sin reemplazar. */
const SIN_PARAMETROS_VALIDOS: CodigoDeCatalogo = "CATALOGO_ACCION_NO_PERMITIDA";

/**
 * Un parámetro público es un importe decimal en texto («13000.000000»): lo decide la primitiva de precios (`precioDeVentaDesdeTexto`, una regla en un solo lugar: forma canónica, hasta 6
 * decimales y el rango de `numeric(18,6)`), no una copia de su gramática. Nada de texto libre.
 */
const esImporteValido = (valor: unknown): valor is string =>
  typeof valor === "string" && precioDeVentaDesdeTexto(valor).ok;

/** Los parámetros que son una fecha civil ya armada por el servidor (`dd/mm/aaaa`, hora de Argentina), no un importe: su forma la decide esta lista y la comprobación de calendario de abajo. */
const PARAMETROS_QUE_SON_FECHA: readonly string[] = ["fecha", "desde", "hasta"];
const FORMA_DE_FECHA_PUBLICA = /^(\d{2})\/(\d{2})\/(\d{4})$/;

/**
 * Una fecha `dd/mm/aaaa` que existe en el calendario (el 31/02 no): nada de texto libre en un marcador. Se arma la fecha y se comprueba que el año y el día salgan iguales: un mes fuera de 1 a 12 cambia el año y un día de más cambia el día, así que el mes
 * no necesita su propia comprobación; y un año de menos de 100 (que `Date.UTC` lleva a 19xx) tampoco pasa por la misma igualdad del año.
 */
function esFechaPublica(valor: unknown): valor is string {
  if (typeof valor !== "string") return false;
  const partes = FORMA_DE_FECHA_PUBLICA.exec(valor);
  if (partes === null) return false;
  const [dia, mes, anio] = [Number(partes[1]), Number(partes[2]), Number(partes[3])];
  const real = new Date(Date.UTC(anio, mes - 1, dia));
  return real.getUTCFullYear() === anio && real.getUTCDate() === dia;
}

function esParametroValido(nombre: string, valor: unknown): valor is string {
  // El nombre de un permiso es de una lista cerrada, nunca texto libre.
  if (nombre === "permiso") return NOMBRES_DE_PERMISO_PUBLICOS.includes(valor as string);
  if (PARAMETROS_QUE_SON_FECHA.includes(nombre)) return esFechaPublica(valor);
  if (PARAMETROS_QUE_SON_POSICION.includes(nombre)) return esPosicionPublica(valor);
  if (nombre === "saldo") return typeof valor === "string" && FORMA_DE_SALDO.test(valor);
  if (nombre === "cantidadDeStock") {
    return typeof valor === "string" && FORMA_DE_CANTIDAD.test(valor);
  }
  return esImporteValido(valor);
}

/** Una cantidad de stock: texto decimal sin signo, con hasta cuatro decimales (la escala del libro). */
const FORMA_DE_CANTIDAD = /^(0|[1-9][0-9]{0,13})(\.[0-9]{1,4})?$/;

/** Los permisos que un código de la tabla puede nombrar, tal como se llaman en «Roles». */
const NOMBRES_DE_PERMISO_PUBLICOS: readonly string[] = [texto({}, "roles.accion.cortesias.dar")];

/** `saldo` es el único importe que puede ser negativo (lo que quedaría en la caja): pesos con hasta dos decimales y signo opcional. */
const FORMA_DE_SALDO = /^-?(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$/;

/** De lo que trae el error, solo los parámetros que el código declara y que tienen forma de decimal. */
function parametrosDe(codigo: CodigoPublico, crudo: unknown): Record<string, string> | undefined {
  const declarados = parametrosDeclarados(codigo);
  if (declarados === undefined || !esObjeto(crudo)) return undefined;
  const salida: Record<string, string> = {};
  for (const nombre of declarados) {
    const valor = Object.hasOwn(crudo, nombre) ? crudo[nombre] : undefined;
    if (esParametroValido(nombre, valor)) salida[nombre] = valor;
  }
  return Object.keys(salida).length === declarados.length ? salida : undefined;
}

const esCodigoPublico = (x: unknown): x is CodigoPublico =>
  typeof x === "string" && Object.hasOwn(CODIGOS_PUBLICOS, x);

/** El detalle de un fallo para el REGISTRO del servidor. Nunca llega a una respuesta. */
export function detalleDeFalla(falla: unknown): string {
  if (falla instanceof Error) return `${falla.name}: ${falla.message}`;
  if (esObjeto(falla) && typeof falla["tipo"] === "string") {
    const partes = ["restriccion", "sqlstate", "mensaje"]
      .map((campo) => falla[campo])
      .filter((v): v is string => typeof v === "string");
    return [falla["tipo"], ...partes].join(" ");
  }
  return typeof falla === "string" ? falla : "falla sin descripción";
}

/**
 * Qué es lo que salió: un código público conocido (de negocio, motivo del guard, sesión vencida) o algo
 * inesperado. Lo que no se reconoce es inesperado: ante la duda, sin detalle y con referencia.
 */
export function clasificarError(error: unknown): Clasificado {
  // Un código de negocio o un motivo del guard viene como texto.
  if (esCodigoPublico(error)) {
    // Un código que exige parámetros no puede salir sin ellos (cerrado: el genérico).
    return {
      tipo: "PUBLICO",
      codigo: parametrosDeclarados(error) === undefined ? error : SIN_PARAMETROS_VALIDOS,
    };
  }
  // O como objeto con `codigo` (`EMPRESA_NO_OPERA { empresaId, motivo }`): solo el código y, si lo hay, el campo.
  if (esObjeto(error) && esCodigoPublico(error["codigo"])) {
    const campo = error["campo"];
    const conCampo =
      typeof campo === "string" && FORMA_DE_CAMPO.test(campo) ? { campo } : ({} as const);
    const parametros = parametrosDe(error["codigo"], error["parametros"]);
    // Un código que exige parámetros y no los trae válidos (importe malformado o ausente) CIERRA: el genérico, sin su campo ni su texto propio. Nunca sale con el marcador `{importe}`.
    if (parametrosDeclarados(error["codigo"]) !== undefined && parametros === undefined) {
      return { tipo: "PUBLICO", codigo: SIN_PARAMETROS_VALIDOS };
    }
    const estado = error["motivo"];
    const claveDeEstado =
      error["codigo"] === "EMPRESA_NO_OPERA" &&
      typeof estado === "string" &&
      Object.hasOwn(CLAVE_DE_EMPRESA_QUE_NO_OPERA, estado)
        ? CLAVE_DE_EMPRESA_QUE_NO_OPERA[estado as EmpresaNoOpera["motivo"]]
        : undefined;
    return {
      tipo: "PUBLICO",
      codigo: error["codigo"],
      ...conCampo,
      ...(parametros === undefined ? {} : { parametros }),
      ...(claveDeEstado === undefined ? {} : { clave: claveDeEstado }),
    };
  }
  return { tipo: "INESPERADO", detalle: detalleDeFalla(error) };
}

/** El error público de un código clasificado (con su campo y su texto propio, si los trae; sin referencia). */
export function errorPublicoDe(
  clasificado: Extract<Clasificado, { tipo: "PUBLICO" }>,
): ErrorPublico {
  // Garantía del núcleo (no de cada llamador): un código que exige parámetros nunca se arma sin ellos, ni siquiera con un `Clasificado` hecho a mano.
  if (
    parametrosDeclarados(clasificado.codigo) !== undefined &&
    clasificado.parametros === undefined
  ) {
    return errorDeCodigo(SIN_PARAMETROS_VALIDOS);
  }
  const base = definicionDe(clasificado.codigo);
  return {
    ...base,
    clave: clasificado.clave ?? base.clave,
    ...(clasificado.campo === undefined ? {} : { campo: clasificado.campo }),
    ...(clasificado.parametros === undefined ? {} : { parametros: clasificado.parametros }),
  };
}

/** El error público de un fallo inesperado: solo el código genérico y la referencia. */
export function errorInesperado(referencia: string, indisponible: boolean): ErrorPublico {
  return { ...errorDeCodigo(indisponible ? "NO_DISPONIBLE" : "ERROR_INTERNO"), referencia };
}

/** El estado HTTP de un código público, para las rutas que responden con él. */
export function estadoHttpDe(codigo: CodigoPublico): number {
  return CODIGOS_PUBLICOS[codigo].estadoHttp;
}

/** El error público de un código conocido, tal cual (sin campo, sin referencia): «sin permiso», «sesión vencida»… */
export function errorDeCodigo(codigo: CodigoPublico): ErrorPublico {
  // Sin parámetros no se puede mostrar un código que los exige: cierra con el genérico.
  return definicionDe(parametrosDeclarados(codigo) === undefined ? codigo : SIN_PARAMETROS_VALIDOS);
}

function definicionDe(codigo: CodigoPublico): ErrorPublico {
  const definicion = CODIGOS_PUBLICOS[codigo];
  return { codigo, clave: definicion.clave, presentacion: definicion.presentacion };
}
