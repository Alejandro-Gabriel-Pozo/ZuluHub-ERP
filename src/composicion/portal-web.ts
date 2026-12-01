import { direccionCanonica } from "../capacidades/activos/direccion-externa";
import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  textoDesdeCentesimas,
  type CasosDeUsoDePortal,
  type ConsultasDePortal,
} from "../modulos/portal/publico";
import { err } from "../primitivas/resultado/resultado";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errorAPublico,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import { traducirErrorDeCatalogo } from "./errores-de-catalogo";
import { leerElPedidoDeGuardarElPortal } from "./entradas-de-portal";

/**
 * El portal de la vidriera para la pantalla de configuración: ver el portal de la empresa y guardarlo. Vive acá, y no en `apps/web`, para probarse con la base real sin levantar Next (igual
 * que `carta-en-linea-web.ts`). El servidor que decide ya existía (`guardarPortalDeLaVidriera`, `verPortalDeLaVidriera`); acá no hay ninguna regla de negocio nueva.
 *
 * Reglas que cumple (cada una con su prueba en `portal-web.test.ts` y `test/integracion/portal-web.test.ts`):
 *  - **El permiso es del caso de uso y de la consulta** (`vidrieras.administrar_portal`, `vidrieras.ver`, dentro de la transacción). Acá no se decide ningún permiso.
 *  - **La empresa y la persona los pone el servidor.** El pedido no trae la empresa, la persona ni el código del portal.
 *  - **Repetir no duplica.** Guardar lleva la clave del gesto (`portalId`): la misma otra vez devuelve el portal ya creado, y el mismo contenido sobre lo guardado es éxito sin escribir.
 *  - **Dos cambios a la vez no se pisan.** Guardar lleva la versión que la persona vio; con una vieja el caso de uso rechaza sin escribir.
 *  - **Todo error de datos es el genérico** («Esta acción no está permitida»; decisión del orquestador: menor texto); la falta de permiso sale como `SIN_PERMISO`. Reusa la traducción del catálogo
 *    (una regla, un lugar): los errores del portal no tienen texto propio.
 *  - **Todo resultado sale por el camino común** (`aRespuesta`, ADR-016): un fallo inesperado sale sin detalle y con referencia.
 */

export type DependenciasDePortalWeb = Readonly<{
  casosDeUso: () => Pick<CasosDeUsoDePortal, "guardarPortalDeLaVidriera">;
  consultas: () => Pick<ConsultasDePortal, "verPortalDeLaVidriera">;
  respuesta: DependenciasDeRespuesta;
}>;

export type TarjetaParaLaPantalla = Readonly<{
  sucursalId: string;
  orden: number;
  visible: boolean;
  nombre: string | null;
  telefono: string | null;
  /** La dirección de la foto, armada de sus partes; nunca el texto que se pegó. */
  foto: string | null;
}>;

/** Un rectángulo en porcentaje de la imagen, como texto decimal (sin números de coma flotante). */
export type ZonaParaLaPantalla = Readonly<{
  id: string;
  sucursalId: string;
  x: string;
  y: string;
  ancho: string;
  alto: string;
  visible: boolean;
}>;

export type SucursalParaLaPantalla = Readonly<{
  id: string;
  nombre: string;
  cartaEnLinea: boolean;
}>;

export type PortalParaLaPantalla = Readonly<{
  id: string;
  version: number;
  variante: string;
  lineaSuperior: string | null;
  titulo: string | null;
  colorEncabezado: string | null;
  colorPagina: string | null;
  colorDetras: string | null;
  logoVisible: boolean;
  imagen: string | null;
  /** La dirección del logo de la empresa, armada de sus partes; `null` si no tiene. */
  logo: string | null;
  /** El camino público del portal (`/s/portal/<código>`); el host lo suma la pantalla. */
  rutaPublica: string;
  /** Las sucursales activas que quien pide puede ver y si su carta está en línea (sin carta en línea no hay tarjeta ni zona). */
  sucursales: readonly SucursalParaLaPantalla[];
  tarjetas: readonly TarjetaParaLaPantalla[];
  zonas: readonly ZonaParaLaPantalla[];
}>;

const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

const conError = (error: unknown, d: DependenciasDePortalWeb): Respuesta<never> => ({
  ok: false,
  error: errorAPublico(traducirErrorDeCatalogo(error), d.respuesta),
});

/** El portal de la empresa (o `null` si todavía no lo creó). Es una LECTURA: no escribe ni audita. */
export async function verElPortal(
  d: DependenciasDePortalWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<PortalParaLaPantalla | null>> {
  try {
    const vista = await d.consultas().verPortalDeLaVidriera(contexto);
    if (!vista.ok) return conError(vista.error, d);
    if (vista.valor === null) return { ok: true, dato: null };
    const { portal, rutaPublica, sucursales } = vista.valor;
    const { datos } = portal;
    return {
      ok: true,
      dato: {
        id: portal.id,
        version: portal.version,
        variante: datos.variante,
        lineaSuperior: datos.lineaSuperior,
        titulo: datos.titulo,
        colorEncabezado: datos.colorEncabezado,
        colorPagina: datos.colorPagina,
        colorDetras: datos.colorDetras,
        logoVisible: datos.logoVisible,
        imagen: datos.imagen === null ? null : direccionCanonica(datos.imagen),
        logo: datos.logo === null ? null : direccionCanonica(datos.logo),
        rutaPublica,
        sucursales: sucursales.map((s) => ({
          id: s.id,
          nombre: s.nombre,
          cartaEnLinea: s.cartaEnLinea,
        })),
        tarjetas: portal.tarjetas.map((t) => ({
          sucursalId: t.sucursalId,
          orden: t.orden,
          visible: t.visible,
          nombre: t.nombre,
          telefono: t.telefono,
          foto: t.foto === null ? null : direccionCanonica(t.foto),
        })),
        zonas: portal.zonas.map((z) => ({
          id: z.id,
          sucursalId: z.sucursalId,
          x: textoDesdeCentesimas(z.x),
          y: textoDesdeCentesimas(z.y),
          ancho: textoDesdeCentesimas(z.ancho),
          alto: textoDesdeCentesimas(z.alto),
          visible: z.visible,
        })),
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

type Guardado = Readonly<{
  portalId: string;
  codigo: string;
  version: number;
  yaExistia: boolean;
}>;

/** Guarda el portal de la empresa (lo crea si no existe). Lo que no tiene la forma pedida es el genérico; el resto lo decide el caso de uso. */
export async function guardarElPortal(
  d: DependenciasDePortalWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Guardado>> {
  const pedido = leerElPedidoDeGuardarElPortal(crudo);
  if (!pedido.ok) return { ok: false, error: GENERICO };
  const { portalId, versionEsperada, portal } = pedido.valor;
  try {
    const guardado = await d.casosDeUso().guardarPortalDeLaVidriera(contexto, {
      ...portal,
      id: portalId,
      ...(versionEsperada === null ? {} : { versionEsperada }),
    });
    return aRespuesta(
      guardado.ok ? guardado : err(traducirErrorDeCatalogo(guardado.error)),
      d.respuesta,
      (salida) => salida,
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
