import { qrComoSvg, qrConLogoComoSvg } from "../adaptadores/qr/qr-svg";
import {
  armarDestinoDeImagenDelPortal,
  direccionCanonica,
} from "../capacidades/activos/direccion-externa";
import type { MemoriaDeLogos } from "../capacidades/activos/memoria-de-logos";
import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  textoDesdeCentesimas,
  type CasosDeUsoDePortal,
  type ConsultasDePortal,
} from "../modulos/portal/publico";
import { err, ok } from "../primitivas/resultado/resultado";
import type { ImagenesExternas } from "../puertos/imagenes-externas";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errorAPublico,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import { traducirErrorDeCatalogo } from "./errores-de-catalogo";
import { leerElPedidoDeGuardarElPortal } from "./entradas-de-portal";
import { logoParaElQr } from "./logo-para-el-qr";
import {
  EXTENSION_DE_LOGO_SERVIDO,
  versionDeLaRuta,
} from "../capacidades/experiencia/vidriera/logo-publico";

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
  /**
   * El host público de la carta de la empresa del contexto (el propio, o el de su marca; nunca el de la app) y el código del portal que muestra la RAÍZ de ese host (o `null`), o `null` si no hay host:
   * la dirección y el QR del portal salen de acá.
   */
  raizPublicaDelPortal: () => (
    contexto: ContextoOperativo,
  ) => Promise<Readonly<{ host: string; codigoDelPortal: string | null }> | null>;
  /** Para el logo del centro del QR: el traedor seguro del logo (el mismo de la página pública) y la memoria de sus bytes. */
  traedorDeLogo: () => Pick<ImagenesExternas, "traerLogo" | "traerImagenDelPortal">;
  memoriaDeLogo: () => MemoriaDeLogos;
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
  /** Dónde la vista previa de ESTA pantalla pide la imagen guardada (`/catalogo/portal/imagen/<versión>.webp`, del host de la app: la CSP no deja la dirección externa); `null` si no hay imagen guardada. */
  rutaDeLaImagen: string | null;
  /** La dirección del logo de la empresa, armada de sus partes; `null` si no tiene. */
  logo: string | null;
  /** La dirección pública del portal (`https://<host>/portal/<código>`): el host público de la carta de la empresa (el propio o el de su marca; nunca el de la app); sin ninguno, solo el camino. */
  direccion: string;
  /** El QR de esa dirección como SVG (nivel «H»); `null` si no hay host (sin dirección completa no hay qué codificar). */
  qrSvg: string | null;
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

/**
 * La dirección pública del portal: el host público de la carta (`raizPublicaDelPortal`: el propio de la empresa o el canónico CARTA de su marca) y, si la raíz de ese host muestra este portal, nada más (la dirección corta); si no, el camino
 * `/portal/<código>`. Sin host, solo el camino (y sin QR). UN solo lugar: si el camino o el host cambian, se cambia acá.
 */
export function direccionPublicaDelPortal(
  host: string | null,
  codigo: string,
  esLaRaiz = false,
): string {
  if (host !== null && esLaRaiz) return `https://${host}`;
  const camino = `/portal/${encodeURIComponent(codigo)}`;
  return host === null ? camino : `https://${host}${camino}`;
}

/**
 * Los bytes del logo de la empresa para el centro del QR del portal; `null` si no hay qué poner (sin logo, logo oculto, cuenta no activa, o el traedor no pudo). Mismo recorrido y misma clave de memoria
 * que la página pública (`logoParaElQr`).
 */
async function logoDelPortalParaElQr(
  d: DependenciasDePortalWeb,
  codigo: string,
  datos: Readonly<{ logoVisible: boolean; logo: Parameters<typeof logoParaElQr>[2] | null }>,
  cuentas: readonly string[],
): Promise<string | null> {
  if (!datos.logoVisible || datos.logo === null) return null;
  return logoParaElQr(
    { traedor: d.traedorDeLogo(), memoria: d.memoriaDeLogo() },
    `portal|${codigo}|logo|${direccionCanonica(datos.logo)}`,
    datos.logo,
    cuentas,
  );
}

/** La dirección de la imagen guardada del portal para quien lo administra (la vista previa): del host de la app, con la versión guardada. UN solo lugar: la arma la lectura y la atiende `imagenDelPortalParaAdministrar`. */
export const rutaDeLaImagenParaAdministrar = (version: string): string =>
  `/catalogo/portal/imagen/${version}${EXTENSION_DE_LOGO_SERVIDO}`;

/**
 * Los bytes de la imagen GUARDADA del portal para la vista previa de quien lo administra, o `null` (la ruta responde un 404 neutro: no hay oráculo). La CSP de la app solo deja imágenes propias, así que la
 * dirección externa no se puede usar en la pantalla: el servidor la trae con el traedor seguro (el mismo del portal público: cuenta declarada, host y ruta permitidos, tamaño, WebP) y la entrega desde acá.
 * Pasos que cortan con `null`: la versión pedida tiene que ser la guardada (ANTES de salir a ningún lado: un enlace viejo o inventado no cuesta una conexión), el portal se lee con el permiso de VER
 * (`vidrieras.ver`, dentro de la consulta) y de la empresa de la sesión, y la imagen sale de lo guardado, nunca de lo que traiga el pedido. Cualquier fallo del portal o del traedor es `null`.
 */
export async function imagenDelPortalParaAdministrar(
  d: DependenciasDePortalWeb,
  contexto: ContextoOperativo,
  tramoDeVersion: string,
): Promise<Uint8Array | null> {
  const version = versionDeLaRuta(tramoDeVersion);
  if (version === null) return null;
  const vista = await d.consultas().verPortalDeLaVidriera(contexto);
  if (!vista.ok || vista.valor === null) return null;
  const { portal, cuentasDeImagen } = vista.valor;
  const partes = portal.datos.imagen;
  if (partes === null || partes.version !== version) return null;
  const destino = armarDestinoDeImagenDelPortal(partes, cuentasDeImagen);
  if (!destino.ok) return null;
  // La empresa (cada portal es de una) y la dirección exacta: una imagen cambiada nunca hereda los bytes ni el fallo de la anterior.
  const clave = `portal-admin|${portal.codigo}|imagen|${direccionCanonica(partes)}`;
  return d.memoriaDeLogo().obtener(clave, async () => {
    const traido = await d.traedorDeLogo().traerImagenDelPortal(destino.valor);
    return traido.ok ? ok(traido.valor) : err({ transitorio: traido.error === "OCUPADO" });
  });
}

/** El portal de la empresa (o `null` si todavía no lo creó). Es una LECTURA: no escribe ni audita. */
export async function verElPortal(
  d: DependenciasDePortalWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<PortalParaLaPantalla | null>> {
  try {
    const vista = await d.consultas().verPortalDeLaVidriera(contexto);
    if (!vista.ok) return conError(vista.error, d);
    if (vista.valor === null) return { ok: true, dato: null };
    const { portal, rutaPublica, sucursales, cuentasDeImagen } = vista.valor;
    // El portal se ve en el host de CARTA, igual que la carta (propio de la empresa o el de su marca; nunca el de la app: ahí /portal/<código> es un 404).
    const raiz = await d.raizPublicaDelPortal()(contexto);
    const host = raiz?.host ?? null;
    // La dirección corta (el host solo) cuando la raíz de ese host muestra ESTE portal; si no, `/portal/<código>`, que sigue valiendo siempre.
    const direccion = direccionPublicaDelPortal(
      host,
      portal.codigo,
      raiz?.codigoDelPortal === portal.codigo,
    );
    const { datos } = portal;
    // Sin host no hay dirección completa que codificar (y no se trae el logo en vano). Un fallo al traer el logo no rompe la pantalla: el QR sale sin logo.
    const logoDelQr =
      host === null
        ? null
        : await logoDelPortalParaElQr(d, portal.codigo, datos, cuentasDeImagen).catch(() => null);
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
        rutaDeLaImagen:
          datos.imagen === null ? null : rutaDeLaImagenParaAdministrar(datos.imagen.version),
        logo: datos.logo === null ? null : direccionCanonica(datos.logo),
        direccion,
        qrSvg:
          host === null
            ? null
            : logoDelQr === null
              ? qrComoSvg(direccion, "H")
              : qrConLogoComoSvg(direccion, logoDelQr),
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
