/**
 * Cabeceras de seguridad y de indexación de cada respuesta de la puerta (armazón web P-3 y P-4; marca,
 * metadatos y SEO §5.1). Funciones puras: el nonce y si el despliegue es de producción entran como dato.
 * El encabezado `X-Robots-Tag` va en la respuesta, y no solo la etiqueta `<meta>`, porque Next puede
 * mandar los metadatos al final del `<body>` y un único encabezado en un solo lugar elimina la
 * categoría de falla «una página se olvidó del noindex».
 */

/**
 * Con qué cara responde la puerta. `NEUTRA` es la de todo host que no se sirve; `SISTEMA` la de las rutas de
 * sistema (el cron y la salud), que responden en cualquier host y nunca se indexan.
 */
export type SuperficieDeRespuesta = "APP" | "LANDING" | "CARTA" | "SITIO" | "NEUTRA" | "SISTEMA";

/** Un nonce en base64 de al menos 16 bytes (22 caracteres): nada que pueda cortar la política con `;`. */
const NONCE_VALIDO = /^[A-Za-z0-9+/]{22,}={0,2}$/;

export const BYTES_DE_UN_NONCE = 16;

export const esNonceValido = (nonce: string): boolean => NONCE_VALIDO.test(nonce);

/**
 * Ruta del endpoint que recibe los reportes de violaciones de la CSP que manda el navegador. ÚNICA fuente de la
 * CADENA: `puerta.ts` la suma a la lista cerrada `RUTAS_DE_SISTEMA` (responde en cualquier host, sin sesión). La
 * carpeta real de la ruta (`apps/web/app/api/seguridad/reporte-csp` y su espejo en `apps/plataforma`) la fija el
 * ruteo por archivos de Next: si se mueve la carpeta, hay que mover también esta constante a mano.
 */
export const RUTA_DEL_REPORTE_DE_CSP = "/api/seguridad/reporte-csp";

/** Nombre con el que la CSP referencia el endpoint en `Reporting-Endpoints` (Reporting API); arbitrario, pero estable. */
const NOMBRE_DEL_REPORTE_DE_CSP = "reporte-csp";

/** El nonce de un pedido a partir de bytes al azar (los sortea quien llama: acá no hay azar). */
export function nonceDe(aleatorio: Uint8Array): string {
  if (aleatorio.length < BYTES_DE_UN_NONCE) {
    throw new RangeError(`el nonce necesita al menos ${BYTES_DE_UN_NONCE} bytes de azar`);
  }
  return btoa(String.fromCharCode(...aleatorio));
}

/**
 * La CSP de la web: scripts solo propios con nonce (`strict-dynamic` deja cargar lo que ellos cargan),
 * estilos propios o con nonce (el tema de marca va en un `<style nonce>`), nada de objetos ni de
 * `<base>`, y la página no se puede enmarcar. Un nonce que no sea base64 es un defecto de quien llama:
 * se lanza antes de ponerlo en una cabecera.
 */
export function politicaDeContenido(nonce: string): string {
  if (!esNonceValido(nonce)) throw new RangeError("nonce inválido para la política de contenido");
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    `style-src 'self' 'nonce-${nonce}'`,
    // `data:` solo para imágenes: el QR fiscal llega como SVG dibujado en el servidor y se muestra en un `<img data:>`
    // (dentro de `<img>` un SVG no ejecuta scripts ni carga recursos). Previene: el QR roto por la CSP (RG 4291).
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    // El navegador manda el reporte de lo que la política bloqueó: `report-to` para los que soportan la Reporting
    // API (con el nombre que declara la cabecera `Reporting-Endpoints`), `report-uri` como respaldo en los que no.
    // Nunca se pierde en silencio una violación (queda en el registro del servidor, nivel warning).
    `report-to ${NOMBRE_DEL_REPORTE_DE_CSP}`,
    `report-uri ${RUTA_DEL_REPORTE_DE_CSP}`,
  ].join("; ");
}

/**
 * De quién es el host que responde, para la regla de indexación: de una marca (host COMPARTIDO por todas sus empresas), de una marca de cliente que tiene UNA sola empresa (DEC-CAT-051: su dominio
 * propio, registrado a nombre de la marca) o de una empresa (host dedicado). Lo traduce `duenioParaIndexar` de `puerta.ts` (que importa este archivo).
 */
export type TipoDeDuenioDeHost = "MARCA" | "MARCA_DE_UNA_EMPRESA" | "EMPRESA";

/**
 * Si la carta se deja indexar según de quién es el host. ÚNICO lugar de esta regla (la cabecera `X-Robots-Tag`, la etiqueta `<meta robots>`, `robots.txt` y `sitemap.xml` salen de `esIndexable`).
 * Dueño, 16/11/2026: las cartas del host compartido (`MARCA`) siguen «no indexar». Dueño, 14/12/2026 (DEC-CAT-050, «2 y el portal también»): las cartas y el portal de una empresa con DOMINIO PROPIO
 * (`EMPRESA`) se indexan. Un host de dueño `EMPRESA` solo llega acá si su dominio está ACTIVO: la puerta pública no resuelve otro (`resolucion_de_host`, migración 0007), así que «dominio propio activo»
 * ya lo garantiza la resolución. DEC-CAT-051 (amplía DEC-CAT-050): el alta de un cliente dedicado registra su dominio a nombre de la MARCA del cliente, no de la empresa; ese host se indexa
 * si la marca NO es la principal y tiene EXACTAMENTE una empresa (`MARCA_DE_UNA_EMPRESA`, lo calcula la resolución). La marca principal, una marca con varias empresas (un revendedor) o sin
 * dato siguen cerradas. Previene: indexar por error las cartas del host compartido (códigos largos, duplicados con el dominio propio, cartas que el cliente quiso discretas).
 */
export const CARTA_INDEXABLE_SEGUN_DUENIO: Readonly<Record<TipoDeDuenioDeHost, boolean>> =
  Object.freeze({
    MARCA: false,
    MARCA_DE_UNA_EMPRESA: true,
    EMPRESA: true,
  });

/** La tabla de quién deja indexar su carta, como dato: `esIndexable` y `cabecerasDe` la reciben para poder probar la regla con la tabla abierta mientras la de producción sigue cerrada. */
type TablaDeCartaIndexable = Readonly<Record<TipoDeDuenioDeHost, boolean>>;

/**
 * ¿Se deja indexar lo que sirve este HOST? La landing en producción; la carta solo en producción y según el dueño del host (tabla de arriba). La app, la neutra y las rutas de sistema nunca.
 * Fuera de producción nada, sea cual sea la superficie. Sin dueño conocido (`null`) o con uno que la tabla no conoce, se cierra.
 */
export const esIndexable = (
  superficie: SuperficieDeRespuesta,
  produccion: boolean,
  duenio: TipoDeDuenioDeHost | null,
  tabla: TablaDeCartaIndexable = CARTA_INDEXABLE_SEGUN_DUENIO,
): boolean => {
  if (!produccion) return false;
  // El sitio de una empresa se indexa como la landing (SUPUESTO, DEC-DOM-003); apagado o sin contenido responde 404, que no se indexa.
  if (superficie === "LANDING" || superficie === "SITIO") return true;
  return superficie === "CARTA" && duenio !== null && tabla[duenio] === true;
};

/**
 * Las páginas de un host de carta que PUEDEN indexarse cuando el host lo es: la carta (`/<código>` o su nombre de dirección, un solo tramo), el portal (`/portal/<código>`) y la raíz `/`. Lista de
 * permitidos: el producto (`/<código>/<producto>`, decenas de páginas casi iguales a la carta, §2.3), las imágenes y todo lo demás llevan `X-Robots-Tag: noindex` aunque el host sea indexable.
 * La raíz entra desde DEC-CAT-069: en un host dedicado ES el portal. La cabecera no puede saber qué hay en `/` (se decide antes de leer la base), así que en la raíz decide la `<meta robots>` de la página,
 * que por defecto es `noindex` y solo la rama que dibuja el portal pasa a `index`; en un host compartido o fuera de producción `esIndexable` ya cierra la cabecera. Es un debilitamiento controlado de un solo
 * recurso. Se mira la ruta tal como llegó, sin decodificar: un tramo con `%2F` sigue siendo un tramo, y una ruta rara cae del lado cerrado.
 */
const RUTA_INDEXABLE_DE_LA_CARTA = /^\/(?:portal\/)?[A-Za-z0-9_-]{1,64}$/;

export const esRutaIndexableDeLaCarta = (ruta: string): boolean =>
  ruta === "/" || RUTA_INDEXABLE_DE_LA_CARTA.test(ruta);

/**
 * HSTS: solo el host que responde, SIN `includeSubDomains`. Los hosts son dominios de CLIENTES (APP, CARTA,
 * LANDING y las rutas de sistema en cualquiera de ellos): un cliente puede tener subdominios que no
 * controlamos (su correo, un sitio viejo sin https), y obligarlos a https desde acá los rompería sin
 * aviso. Si se quita esta decisión, un navegador que visitó un host nuestro deja de aceptar http en
 * TODOS los subdominios del cliente.
 */
const HSTS = "max-age=31536000";

/** Las cabeceras de toda respuesta de la puerta, de cualquier superficie. */
export function cabecerasDe(
  superficie: SuperficieDeRespuesta,
  nonce: string,
  /** `duenio` y `ruta` solo importan para la carta; si falta alguno, se cierra (nunca indexable). */
  opciones: Readonly<{
    produccion: boolean;
    duenio?: TipoDeDuenioDeHost | null;
    /** La ruta pedida (sin consulta), para la carta: solo la carta y el portal pueden quedar sin `noindex` (`esRutaIndexableDeLaCarta`). */
    ruta?: string;
    tabla?: TablaDeCartaIndexable;
    /**
     * EXCEPCIÓN declarada (V1c): la ruta del logo de la carta decide su propio `Cache-Control` (`public, max-age=86400` solo en el 200 de la imagen; todo lo demás, `private, no-store`).
     * Quien la pasa es `decidirPuerta`, solo para la superficie CARTA y la ruta exacta del logo; sin ella rige siempre `private, no-store`.
     */
    cacheDelLogo?: boolean;
  }>,
): Readonly<Record<string, string>> {
  return Object.freeze({
    "Content-Security-Policy": politicaDeContenido(nonce),
    "Reporting-Endpoints": `${NOMBRE_DEL_REPORTE_DE_CSP}="${RUTA_DEL_REPORTE_DE_CSP}"`,
    "Strict-Transport-Security": HSTS,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    ...(opciones.cacheDelLogo === true ? {} : { "Cache-Control": "private, no-store" }),
    ...(esIndexable(superficie, opciones.produccion, opciones.duenio ?? null, opciones.tabla) &&
    (superficie !== "CARTA" ||
      (opciones.ruta !== undefined && esRutaIndexableDeLaCarta(opciones.ruta)))
      ? {}
      : { "X-Robots-Tag": "noindex" }),
  });
}
