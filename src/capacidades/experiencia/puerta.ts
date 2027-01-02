/**
 * Puerta por host de la web (W0 la dejó mínima; W4 la completa). Decide qué hace `apps/web/proxy.ts`
 * con un pedido, sin tocar Next: es una función pura de los encabezados, la ruta y la RESOLUCIÓN DEL
 * HOST (que entra como dato: quién la calcula, y contra qué base, no es asunto de acá). Así se prueba y
 * se muta sin levantar nada. Garantías (marcas y planes §B.2.1; armazón web §3.2):
 *  - la identidad del pedido es el `host`, nunca el reenviado por proxies (un cliente lo puede inventar);
 *  - los encabezados internos `x-pd-*` que manda el cliente se descartan siempre: solo la puerta los
 *    pone, y si pasaran, un cliente podría fingir un nonce, una marca o una superficie;
 *  - host desconocido, retirado, inválido, de una superficie que esta app no sirve o con la base caída
 *    = la página neutra (nunca la marca principal): 404, y 503 si la causa fue un fallo de la base;
 *  - nadie entra por una URL interna (`/s/…`): pedida desde afuera es la neutra, aunque el host sea bueno;
 *  - `/api/**` solo en un host APP; en cualquier otro (landing, carta, neutra) es la neutra. La ÚNICA excepción es
 *    la lista cerrada `RUTAS_DE_SISTEMA` (el cron de trabajos, la salud, el webhook del correo recibido y el reporte de violaciones de la CSP):
 *    Vercel pide las dos primeras con un host técnico que no es de ninguna marca, y la tercera la manda el
 *    navegador de cualquier visitante (landing, carta o un host desconocido) sin sesión ni marca resuelta; las
 *    tres responden en cualquier host, sin mirar la marca, y cada una se autoriza o se limita por su cuenta;
 *  - toda respuesta de la puerta lleva las cabeceras de `cabeceras.ts`.
 * Cada página, acción y ruta vuelve a resolver la puerta por su cuenta: nada de esto es la única barrera.
 */
import {
  cabecerasDe,
  politicaDeContenido,
  RUTA_DEL_REPORTE_DE_CSP,
  type SuperficieDeRespuesta,
  type TipoDeDuenioDeHost,
} from "./cabeceras";
import { caminoDeRutaPropia } from "./ruta-propia";

/** Prefijo de los encabezados que solo pone la puerta. En minúsculas: `Headers` normaliza los nombres. */
export const PREFIJO_DE_ENCABEZADO_INTERNO = "x-pd-";

/** El webhook de Resend con el correo recibido (tramo 4, C4): su garantía es la firma del webhook, no el host ni la sesión. */
export const RUTA_DEL_CORREO_RECIBIDO = "/api/correo/recibido";

/**
 * Las rutas de sistema: lista CERRADA y exacta (sin prefijos, sin mayúsculas, sin barra final). El cron de
 * Vercel y quien vigila la salud las piden con un host que no es de ninguna marca (`*.vercel.app`); el reporte de
 * CSP lo manda el navegador de cualquier visitante de la landing, la carta o un host que ni siquiera se resuelve,
 * también sin marca ni sesión. El resto de `/api/**` fuera de un host APP es la neutra. Agregar una ruta acá es
 * abrir una puerta a cualquier host: se hace a propósito y con su propia garantía (la del cron, el secreto; la de
 * la salud y la del reporte de CSP, no decir nada; la del correo recibido, la firma del webhook).
 */
export const RUTAS_DE_SISTEMA: readonly string[] = Object.freeze([
  "/api/trabajos/cron",
  "/api/salud",
  RUTA_DEL_CORREO_RECIBIDO,
  RUTA_DEL_REPORTE_DE_CSP,
]);

export const esRutaDeSistema = (ruta: string): boolean => RUTAS_DE_SISTEMA.includes(ruta);

/** El encabezado interno con el nonce del pedido: lo lee el servidor para marcar sus `<style>`. */
export const ENCABEZADO_DE_NONCE = "x-pd-nonce";

/** Ruta interna de la página neutra. Nadie entra por URL directa: la puerta reescribe hacia ella. */
export const RUTA_NEUTRA = "/s/neutra";

/**
 * Las superficies que esta app sirve, cada una con su prefijo interno. `CONSOLA` no está: es otra app
 * (`apps/plataforma`), y un host de consola en esta es un host desconocido. `CARTA` está contemplada
 * (reescribe a `/s/carta/…`), pero su pantalla la trae el tramo de la carta, no este.
 */
export const SUPERFICIES_SERVIBLES = ["APP", "LANDING", "CARTA", "SITIO"] as const;
export type SuperficieServible = (typeof SUPERFICIES_SERVIBLES)[number];

export const RUTA_INTERNA_DE: Readonly<Record<SuperficieServible, string>> = Object.freeze({
  APP: "/s/app",
  LANDING: "/s/landing",
  CARTA: "/s/carta",
  SITIO: "/s/sitio",
});

/** Lo único público de una marca que se pinta: su nombre, su tema ya validado y su aplicación. */
export type MarcaPublica = Readonly<{
  /** El nombre visible de la versión vigente. */
  nombre: string;
  /** Los tokens del tema ya validados por `modulos/marcas` (`#rrggbb`); los que falten, rigen los neutros. */
  tema: Readonly<Record<string, string>>;
  /** El host canónico de la aplicación de la marca, ya normalizado; `null` si todavía no tiene. */
  hostDeApp: string | null;
}>;

/**
 * De quién es el host: de una marca (host compartido por todas sus empresas) o de UNA empresa (host dedicado). Viaja con la puerta para que quien sirve datos de
 * una empresa pueda acotarlos a la del host (H-DOM-1: un host dedicado a la empresa A servía la carta de la B, de la misma marca).
 */
export type DuenioDeLaPuerta =
  | Readonly<{
      tipo: "MARCA";
      /**
       * La única empresa de una marca de CLIENTE, si el host es de carta y la marca tiene exactamente una (DEC-CAT-051: el dominio propio que el alta registró a nombre de la marca del cliente).
       * Ausente = no se sabe o no es así: se cierra. Solo lo mira la regla de indexación; lo que el host sirve sigue acotado por la marca.
       */
      empresaUnica?: string;
    }>
  | Readonly<{ tipo: "EMPRESA"; empresaId: string }>;

/**
 * Cómo ve la regla de indexación al dueño del host (`CARTA_INDEXABLE_SEGUN_DUENIO`): la empresa; la marca de cliente con una sola empresa; o la marca (host compartido). UN lugar: lo usan la
 * cabecera `X-Robots-Tag` (acá) y la página, `robots.txt` y `sitemap.xml` (`pedido.ts`).
 */
export const duenioParaIndexar = (duenio: DuenioDeLaPuerta): TipoDeDuenioDeHost =>
  duenio.tipo === "EMPRESA"
    ? "EMPRESA"
    : duenio.empresaUnica === undefined
      ? "MARCA"
      : "MARCA_DE_UNA_EMPRESA";

/**
 * ¿Es un host DEDICADO a una sola empresa (una instalación: su dominio propio, DEC-CAT-050/051)? El dueño es la empresa, o la marca de un cliente con exactamente UNA empresa; todo lo demás (la marca
 * con varias empresas o sin dato) es compartido. Sale de `duenioParaIndexar`: una sola lectura del dueño, y ante la duda (`empresaUnica` ausente) es compartido. En un host dedicado el portal vive en la
 * raíz `/` y su código no se muestra nunca (DEC-CAT-069).
 */
export const esHostDedicado = (duenio: DuenioDeLaPuerta): boolean =>
  duenioParaIndexar(duenio) !== "MARCA";

/** Lo que de un host sirve para acotar datos de una empresa: la marca por cuya puerta se entra y el dueño del host. */
export type AlcanceDelHost = Readonly<{ marcaId: string; duenio: DuenioDeLaPuerta }>;

/** Un host servible con la marca que le corresponde y su dueño. */
export type PuertaResuelta = AlcanceDelHost &
  Readonly<{
    host: string;
    superficie: SuperficieServible;
    marca: MarcaPublica;
  }>;

/** Cómo terminó de resolverse un host. Un fallo de la base NO es «desconocido»: se distingue. */
export type EstadoDeLaResolucion =
  | Readonly<{ tipo: "RESUELTA"; puerta: PuertaResuelta }>
  | Readonly<{ tipo: "DESCONOCIDO" }>
  | Readonly<{ tipo: "NO_DISPONIBLE" }>;

export const HOST_DESCONOCIDO: EstadoDeLaResolucion = Object.freeze({ tipo: "DESCONOCIDO" });
export const HOST_NO_DISPONIBLE: EstadoDeLaResolucion = Object.freeze({ tipo: "NO_DISPONIBLE" });

export type EntradaDePuerta = Readonly<{
  /** Los encabezados tal como llegaron. */
  encabezados: Headers;
  /** El `pathname` del pedido, tal como llegó (sin consulta). */
  ruta: string;
  resolucion: EstadoDeLaResolucion;
  /** Si el despliegue es el de producción (`VERCEL_ENV`): fuera de él nada se indexa. */
  produccion: boolean;
  /** El nonce de este pedido (`nonceDe`). */
  nonce: string;
}>;

export type DecisionDePuerta = Readonly<{
  /**
   * `REESCRIBIR`: el pedido sigue a `rutaInterna`; `SEGUIR`: sigue por su ruta (una API de un host APP); `RESPONDER`: la puerta contesta ella misma, con el estado y sin cuerpo (host que
   * no se resuelve).
   */
  accion: "REESCRIBIR" | "SEGUIR" | "RESPONDER";
  /** A dónde se reescribe; `null` si la acción es `SEGUIR` o `RESPONDER`. */
  rutaInterna: string | null;
  /** El estado que pone la puerta: 404 neutra, 503 si la base falló; `null` si lo decide la página. */
  estado: 404 | 503 | null;
  /** Con qué cara se responde (decide las cabeceras). */
  superficie: SuperficieDeRespuesta;
  /** Los encabezados del pedido que sigue su camino: sin ningún `x-pd-*` del cliente, con los propios. */
  encabezadosDePedido: Headers;
  /** Los encabezados que se suman a la respuesta. */
  encabezadosDeRespuesta: Readonly<Record<string, string>>;
}>;

/**
 * El host del pedido: SOLO la cabecera `host` (con la que Vercel enruta al proyecto). El reenviado
 * y compañía no se miran nunca. Vacío si no vino. Sin normalizar: eso lo hace `normalizarHost` de
 * `modulos/marcas`, la única definición de qué es un host válido.
 */
export function hostDelPedido(encabezados: Headers): string {
  return encabezados.get("host") ?? "";
}

/** Copia los encabezados sin ninguno interno. No modifica el original. */
export function sinEncabezadosInternos(entrantes: Headers): Headers {
  const limpios = new Headers();
  entrantes.forEach((valor, nombre) => {
    if (!nombre.startsWith(PREFIJO_DE_ENCABEZADO_INTERNO)) limpios.append(nombre, valor);
  });
  return limpios;
}

/**
 * ¿Es `/s` o está debajo de `/s/`? Se mira cruda y decodificada, sin distinguir mayúsculas: `/S/app` y
 * `/%73/app` tampoco entran. Las rutas internas solo las alcanza una reescritura de la puerta.
 */
function esRutaInterna(ruta: string, decodificada: string): boolean {
  const candidatas = [ruta, decodificada].map((r) => r.toLowerCase());
  return candidatas.some((r) => r === "/s" || r.startsWith("/s/"));
}

/**
 * ¿Es la ruta del logo de la carta o de su ícono (`/<código>/logo/<versión>.webp`, `/<código>/icono/<versión>.webp`)? Lista de permitidos y exacta: código de letras, dígitos, `_` y `-`; versión solo de dígitos; nada más
 * (ni barra final, ni mayúsculas en `logo`, ni otra extensión, ni escapes). Es lo único que la puerta deja decidir su caché a la propia ruta.
 */
export const esRutaDelLogoDeLaCarta = (ruta: string): boolean =>
  /^\/[A-Za-z0-9_-]{1,64}\/(?:logo|icono)\/[0-9]{1,12}\.webp$/.test(ruta);

const esRutaDeApi = (ruta: string): boolean => ruta === "/api" || ruta.startsWith("/api/");

export function decidirPuerta(entrada: EntradaDePuerta): DecisionDePuerta {
  const { encabezados, ruta, resolucion, produccion, nonce } = entrada;
  const puerta = resolucion.tipo === "RESUELTA" ? resolucion.puerta : null;
  const armar = (
    accion: DecisionDePuerta["accion"],
    rutaInterna: string | null,
    estado: DecisionDePuerta["estado"],
    superficie: SuperficieDeRespuesta,
    cacheDelLogo = false,
  ): DecisionDePuerta => {
    const encabezadosDePedido = sinEncabezadosInternos(encabezados);
    // El nonce llega a Next por la propia CSP (así marca sus scripts) y a nuestro servidor por el interno.
    encabezadosDePedido.set("content-security-policy", politicaDeContenido(nonce));
    encabezadosDePedido.set(ENCABEZADO_DE_NONCE, nonce);
    return {
      accion,
      rutaInterna,
      estado,
      superficie,
      encabezadosDePedido,
      encabezadosDeRespuesta: cabecerasDe(superficie, nonce, {
        produccion,
        duenio: puerta === null ? null : duenioParaIndexar(puerta.duenio),
        ruta,
        cacheDelLogo,
      }),
    };
  };

  const aLaNeutra = (): DecisionDePuerta =>
    armar("REESCRIBIR", RUTA_NEUTRA, resolucion.tipo === "NO_DISPONIBLE" ? 503 : 404, "NEUTRA");

  // Antes que todo lo demás y sin mirar la resolución: ni la marca ni la base de marcas intervienen.
  if (esRutaDeSistema(ruta)) return armar("SEGUIR", null, null, "SISTEMA");
  // Host que no se resuelve: 404 plano que contesta la puerta, sin reescribir a ninguna página. Una reescritura a la neutra, con el encabezado de RSC que pone Next en el pedido interno de un
  // `redirect()` de una acción (a `localhost:<puerto>`), salía como flujo RSC y el navegador mostraba «No encontrado» en lugar de la pantalla de destino (caso real: «Guardar» una mesa del salón,
  // 17/11/2026). No distingue `localhost` de ningún otro host desconocido y no abre ningún host ni ruta: sigue cerrando ante la duda. Chequeo: `puerta.test.ts` y `test/web/proxy.test.ts`.
  if (resolucion.tipo === "DESCONOCIDO") return armar("RESPONDER", null, 404, "NEUTRA");
  const real = caminoDeRutaPropia(ruta);
  if (puerta === null || real === null || esRutaInterna(ruta, real)) return aLaNeutra();
  if (esRutaDeApi(ruta)) {
    return puerta.superficie === "APP" ? armar("SEGUIR", null, null, "APP") : aLaNeutra();
  }
  const prefijo = RUTA_INTERNA_DE[puerta.superficie];
  const cacheDelLogo = puerta.superficie === "CARTA" && esRutaDelLogoDeLaCarta(ruta);
  return armar(
    "REESCRIBIR",
    ruta === "/" ? prefijo : `${prefijo}${ruta}`,
    null,
    puerta.superficie,
    cacheDelLogo,
  );
}
