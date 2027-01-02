import "server-only";
/**
 * Parte dedicada de `modulos.ts` (archivo central, ver su encabezado): Las ofertas de botones del módulo vidriera: carta en línea y ocultar productos.
 */
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { ofertaDe, permisosDeLaPersona } from "./permisos-de-la-persona";

/** Qué botones de «Carta en línea» se ofrecen activos hoy (una sola lectura de permisos). */
export type OfertaDeLaCarta = Readonly<{ guardar: boolean; poner: boolean; sacar: boolean }>;

/** ¿Qué puede hacer con la carta en línea? La oferta de `vidrieras.editar`, `.publicar_en_linea` y `.retirar_de_linea`; sin permisos legibles, todo `false`. Solo apaga botones: el guard decide. Chequeo: `test/web/carta-en-linea-acceso.test.ts`. */
export async function ofertaDeLaCartaEnLinea(
  contexto: ContextoOperativo,
): Promise<OfertaDeLaCarta> {
  const permisos = await permisosDeLaPersona(contexto);
  if (permisos === null) return { guardar: false, poner: false, sacar: false };
  return {
    guardar: ofertaDe("vidrieras.editar", permisos).permitida,
    poner: ofertaDe("vidrieras.publicar_en_linea", permisos).permitida,
    sacar: ofertaDe("vidrieras.retirar_de_linea", permisos).permitida,
  };
}

/** ¿Puede ocultar o volver a mostrar un producto en un local? La oferta de `vidrieras.marcar_disponibilidad`; sin permisos legibles, `false`. Solo apaga el botón (A15): el guard decide. Chequeo: `test/web/ocultar-acceso.test.ts`. */
export async function puedeOcultarEnElLocal(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos !== null && ofertaDe("vidrieras.marcar_disponibilidad", permisos).permitida;
}

/** ¿Puede ocultar o volver a mostrar un producto en toda la empresa? La oferta de `vidrieras.ocultar_en_empresa` (dueño, 22A), con el mismo cierre. Chequeo: `test/web/ocultar-acceso.test.ts`. */
export async function puedeOcultarEnLaEmpresa(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos !== null && ofertaDe("vidrieras.ocultar_en_empresa", permisos).permitida;
}

/** Qué se ofrece activo en «Portal» hoy: la oferta de `vidrieras.administrar_portal`; sin permisos legibles, `false`. Solo apaga botones: el guard decide. Chequeo: `test/web/portal-acceso.test.ts`. */
export type OfertaDelPortal = Readonly<{ guardar: boolean }>;

export async function ofertaDelPortal(contexto: ContextoOperativo): Promise<OfertaDelPortal> {
  const permisos = await permisosDeLaPersona(contexto);
  return {
    guardar: permisos !== null && ofertaDe("vidrieras.administrar_portal", permisos).permitida,
  };
}

/** ¿La empresa tiene Reservas activo? La misma condición con la que el sitio público muestra los tipos de habitación; sin permisos legibles, `false`. Chequeo: `test/web/sitio-reservas.test.ts`. */
export async function tieneReservasActivas(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos?.modulos.activos.includes("reservas") === true;
}
