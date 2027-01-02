import "server-only";
/**
 * Parte dedicada de `modulos.ts` (archivo central, ver su encabezado): La base común de las ofertas de botones: lee los permisos de la persona una vez por pedido (la única llamada a permisosDelActor de servidor/) y decide si una acción se ofrece y con qué motivo.
 */
import { cache } from "react";
import type { ErrorPublico, Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { claveDelNombreDeLaAccion } from "../../../src/capacidades/vocabulario/nombre-de-la-accion";
import { texto } from "../../../src/capacidades/vocabulario/vocabulario";
import {
  CATALOGO_DE_MODULOS,
  type ClaveAccion,
  type ClaveModulo,
} from "../../../src/capacidades/modulos/catalogo";
import type { ClaveDeTexto } from "../../../src/capacidades/vocabulario/catalogo";
import { web } from "./composicion";
import type { OfertaDeAccion } from "../ui/plantillas/configuracion-fiscal/modelo-de-puntos-de-venta";

/**
 * Los permisos de la persona, o `null` si no se pudieron leer (un rechazo o una excepción): la barra y el botón de anular no abren
 * nada por las dudas. Una excepción no se traga en silencio: queda en el registro del servidor, con el mismo formato que los demás
 * (`[etiqueta] qué falló (Tipo)`), SOLO el tipo de la falla, nunca su texto (puede traer datos de la base). Previene: que una base
 * caída deje la barra vacía sin que nadie lo vea. Chequeo: `test/web/modulos-de-la-barra.test.ts`.
 *
 * Con `cache` de React se lee UNA vez por pedido: la barra y los botones de la página comparten el mismo `contexto` (la misma
 * referencia), así que la segunda llamada no vuelve a abrir una transacción. Previene: dos lecturas de los permisos por pantalla.
 * Se define UNA sola vez, acá: `test/arquitectura/ofertas-por-modulo.test.ts` falla si otro archivo de `servidor/` llama a `permisosDelActor`.
 */
export const permisosDeLaPersona = cache(async (contexto: ContextoOperativo) => {
  try {
    const permisos = await web.consultasDeEmpresas().permisosDelActor(contexto);
    return permisos.ok ? permisos.valor : null;
  } catch (error) {
    console.error(
      `[modulos] no se pudieron leer los permisos de la persona (${error instanceof Error ? error.name : "falla que no es un Error"})`,
    );
    return null;
  }
});

export type PermisosLeidos = NonNullable<Awaited<ReturnType<typeof permisosDeLaPersona>>>;

/**
 * Qué campos de un producto se dibujan según los módulos de la empresa (en solo lectura también: el dato está). Sin permisos leídos, ninguno (cierra): lo guardado se conserva igual.
 */
export async function camposDeProductoPorModulo(
  contexto: ContextoOperativo,
): Promise<Readonly<{ cocina: boolean; carta: boolean; servicio: boolean }>> {
  const permisos = await permisosDeLaPersona(contexto);
  return {
    cocina: tieneElModulo(permisos, "comandas"),
    carta: tieneElModulo(permisos, "vidriera"),
    // Solo con turnos ACTIVO se puede cargar un servicio; en solo lectura no se crean.
    servicio: permisos !== null && permisos.modulos.activos.includes("turnos"),
  };
}

/** Activo o en solo lectura. Sin permisos leídos, no (cierra). */
const tieneElModulo = (permisos: PermisosLeidos | null, modulo: ClaveModulo): boolean =>
  permisos !== null &&
  (permisos.modulos.activos.includes(modulo) || permisos.modulos.enSoloLectura.includes(modulo));

/** Los módulos de la empresa (activos o en solo lectura), para no dibujar lo de los demás. Sin permisos leídos, ninguno. */
export async function modulosQueTieneLaEmpresa(
  contexto: ContextoOperativo,
): Promise<ReadonlySet<string>> {
  const permisos = await permisosDeLaPersona(contexto);
  return new Set(
    permisos === null ? [] : [...permisos.modulos.activos, ...permisos.modulos.enSoloLectura],
  );
}

/** ¿La empresa tiene el módulo? Para dibujar o no lo que es de ese módulo. */
export async function seVeElModulo(
  contexto: ContextoOperativo,
  modulo: ClaveModulo,
): Promise<boolean> {
  return tieneElModulo(await permisosDeLaPersona(contexto), modulo);
}

/** De una acción, su módulo, el estado de construcción de ese módulo y su efecto: el catálogo es el único dueño de esos datos. */
function dondeVive(accion: ClaveAccion): {
  modulo: ClaveModulo;
  enDesarrollo: boolean;
  creaAmplia: boolean;
} {
  for (const [modulo, definicion] of Object.entries(CATALOGO_DE_MODULOS) as [
    ClaveModulo,
    (typeof CATALOGO_DE_MODULOS)[ClaveModulo],
  ][]) {
    const acciones: Readonly<Record<string, { efecto: string }>> = definicion.acciones;
    const propia = Object.hasOwn(acciones, accion) ? acciones[accion] : undefined;
    if (propia !== undefined) {
      // Se compara como texto: hoy ningún módulo del catálogo está en desarrollo y el tipo literal ya no deja escribir la comparación (volver a cerrar uno es cambiar su `estado`).
      const estado: string = definicion.estado;
      return {
        modulo,
        enDesarrollo: estado === "en_desarrollo",
        creaAmplia: propia.efecto === "CREA_AMPLIA",
      };
    }
  }
  throw new Error(`La acción ${accion} no está en el catálogo de módulos`);
}

/**
 * Si el servidor deja hacer `accion` hoy y, si no, el motivo con un texto que YA existe en el catálogo. Sigue el mismo orden que
 * el guard (`evaluarGuard`): en desarrollo, módulo no activo, módulo en solo lectura (solo para las acciones que crean o amplían) y,
 * por último, el rol. `permisosDelActor` no devuelve los módulos en desarrollo ni los no activos (ni sus acciones): por eso «en
 * desarrollo» se distingue mirando el catálogo.
 */
export function ofertaDe(accion: ClaveAccion, permisos: PermisosLeidos): OfertaDeAccion {
  if (permisos.acciones.includes(accion)) return { permitida: true, motivo: null };
  const { modulo, enDesarrollo, creaAmplia } = dondeVive(accion);
  const enSoloLectura = permisos.modulos.enSoloLectura.includes(modulo);
  let clave: ClaveDeTexto = "motivo.sin_permiso";
  if (enDesarrollo) clave = "motivo.modulo_en_desarrollo";
  else if (!enSoloLectura && !permisos.modulos.activos.includes(modulo))
    clave = "motivo.modulo_no_activo";
  else if (enSoloLectura && creaAmplia) clave = "motivo.modulo_en_solo_lectura";
  return { permitida: false, motivo: texto({}, clave) };
}

/**
 * ¿La persona puede `accion` hoy? Es la oferta de esa acción (`ofertaDe`): con el módulo en desarrollo, en solo lectura o sin el rol, no.
 * Si no se pudieron leer los permisos, `false` (cierra, no abre). Ocultar no es autorizar: la acción vuelve a pasar por el guard. Es solo
 * la ayuda que apaga el botón.
 */
export async function puedeLaAccion(
  contexto: ContextoOperativo,
  accion: ClaveAccion,
): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos !== null && ofertaDe(accion, permisos).permitida;
}

/**
 * La oferta de `accion` para un botón con el cliente adelante (DEC-PAN-138): si lo que falta es el permiso, el motivo dice CUÁL, con su nombre del catálogo de roles, para saber a quién pedírselo. Los demás
 * motivos son los de `ofertaDe`. Sin permisos leídos no se ofrece y no se afirma nada. Ocultar no es autorizar: la acción vuelve a pasar por el guard.
 */
export async function ofertaConNombreDelPermiso(
  contexto: ContextoOperativo,
  accion: ClaveAccion,
): Promise<OfertaDeAccion> {
  const permisos = await permisosDeLaPersona(contexto);
  if (permisos === null) return { permitida: false, motivo: null };
  const oferta = ofertaDe(accion, permisos);
  if (oferta.permitida || oferta.motivo !== texto({}, "motivo.sin_permiso")) return oferta;
  return {
    permitida: false,
    motivo: texto({}, "error.sin_permiso_con_nombre", {
      // El tipo lo fija la prueba de roles: toda acción del catálogo tiene su nombre.
      permiso: texto({}, claveDelNombreDeLaAccion(accion) as ClaveDeTexto),
    }),
  };
}

/**
 * El rechazo por permiso con su salida (DEC-PAN-138): nombra el primer permiso de `acciones` que a la persona le falta. Si el error es otro, no se pudieron leer sus permisos o no le falta
 * ninguno, sale como llegó.
 */
export async function errorConElPermisoQueFalta(
  contexto: ContextoOperativo,
  error: ErrorPublico,
  acciones: readonly ClaveAccion[],
): Promise<ErrorPublico> {
  if (error.codigo !== "SIN_PERMISO") return error;
  const permisos = await permisosDeLaPersona(contexto);
  const falta =
    permisos === null ? undefined : acciones.find((a) => !permisos.acciones.includes(a));
  if (falta === undefined) return error;
  return {
    ...error,
    clave: "error.sin_permiso_con_nombre",
    parametros: { permiso: texto({}, claveDelNombreDeLaAccion(falta) as ClaveDeTexto) },
  };
}

/**
 * Para una pantalla que junta funciones con permisos distintos: al entrar no se sabe cuál quería usar la persona, así que se nombran TODOS los que le faltan (con uno solo, como siempre).
 */
export async function errorConLosPermisosQueSirven(
  contexto: ContextoOperativo,
  error: ErrorPublico,
  acciones: readonly ClaveAccion[],
): Promise<ErrorPublico> {
  if (error.codigo !== "SIN_PERMISO") return error;
  const permisos = await permisosDeLaPersona(contexto);
  const faltan = permisos === null ? [] : acciones.filter((a) => !permisos.acciones.includes(a));
  if (faltan.length < 2) return errorConElPermisoQueFalta(contexto, error, faltan);
  return {
    ...error,
    clave: "error.sin_permiso_con_varios_nombres",
    parametros: {
      permisos: faltan
        .map((a) => `«${texto({}, claveDelNombreDeLaAccion(a) as ClaveDeTexto)}»`)
        .join(", "),
    },
  };
}

/** La respuesta tal cual si salió; si la rechazaron por permiso, con el nombre del que falta (DEC-PAN-138), también si se perdió con la pantalla abierta. */
export async function diciendoElPermiso<D>(
  contexto: ContextoOperativo,
  respuesta: Respuesta<D>,
  accion: ClaveAccion,
): Promise<Respuesta<D>> {
  return respuesta.ok
    ? respuesta
    : {
        ...respuesta,
        error: await errorConElPermisoQueFalta(contexto, respuesta.error, [accion]),
      };
}
