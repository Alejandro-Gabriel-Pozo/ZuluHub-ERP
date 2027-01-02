import { z } from "zod";
import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { CodigoDeCatalogo } from "../capacidades/experiencia/respuesta-de-catalogo";
import type { ContextoOperativo } from "../contexto/contexto";
import { largoEnCaracteres } from "../primitivas/contacto/una-linea";
import { LARGO_MAXIMO_EN_EL_SITIO } from "../primitivas/texto/datos-de-sitio";
import type {
  CasosDeUsoDePortal,
  ConsultasDePortal,
  ErrorDeSitio,
  SitioParaAdministrar,
} from "../modulos/portal/publico";
import { aRespuestaDeExcepcion, errorAPublico, type DependenciasDeRespuesta } from "./a-respuesta";
import { entero, identificador, leer, texto } from "./entradas-de-facturacion-lectura";
import { traducirErrorDeCatalogo } from "./errores-de-catalogo";

/**
 * El sitio de la empresa para la pantalla «Sitio»: ver, guardar y publicar. Sin reglas de negocio: el permiso, la validez y la versión los decide el caso de uso.
 *  - La empresa y la persona las pone el servidor; el pedido no las trae.
 *  - La versión vieja sale con el aviso ya aprobado «Los datos cambiaron mientras los mirabas…»; el resto, como en el portal (genérico o `SIN_PERMISO`).
 *  - Sin alcance a todas las sucursales no se cambia nada del sitio: se dice quién lo resuelve (DEC-PAN-138).
 */
export type DependenciasDeSitioWeb = Readonly<{
  casosDeUso: () => Pick<
    CasosDeUsoDePortal,
    "guardarSitio" | "publicarSitio" | "mostrarAlojamiento"
  >;
  consultas: () => Pick<ConsultasDePortal, "verSitio">;
  respuesta: DependenciasDeRespuesta;
}>;

/**
 * La cota de FORMA del texto, holgada a propósito: acá se cuenta como el navegador (un emoji son dos o más, y cada salto llega como dos) y todavía sin recortar. El
 * tope exacto, en caracteres, lo decide el dominio.
 */
const TEXTO_LARGO = z.string().max(LARGO_MAXIMO_EN_EL_SITIO.texto * 8);

const GUARDAR = z.object({
  sitioId: identificador,
  versionEsperada: entero.nullable(),
  encabezado: texto,
  tituloDeSucursales: texto.optional(),
  texto: TEXTO_LARGO.optional(),
});
const PUBLICAR = z.object({ publicado: z.boolean(), versionEsperada: entero });
const ALOJAMIENTO = z.object({ mostrar: z.boolean(), versionEsperada: entero });

const SIN_ALCANCE: Readonly<{ codigo: CodigoDeCatalogo }> = {
  codigo: "CATALOGO_SITIO_NECESITA_TODAS_LAS_SUCURSALES",
};

/** Un texto pasado de largo que llega igual (sin JavaScript, una pantalla vieja) se dice como en la pantalla; lo demás sale como siempre. */
function textoPasadoDeLargo(texto: string) {
  const n = largoEnCaracteres(texto.replace(/\r\n?/g, "\n").trim());
  const maximo = LARGO_MAXIMO_EN_EL_SITIO.texto;
  return n <= maximo
    ? null
    : ({
        codigo: "CATALOGO_SITIO_TEXTO_LARGO",
        parametros: { letras: String(n), maximoDeLetras: String(maximo) },
      } as const);
}

const NO_ES_UN_PEDIDO = {
  ok: false,
  error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA"),
} as const;

async function responder<T>(
  d: DependenciasDeSitioWeb,
  trabajo: () => Promise<{ ok: true; valor: T } | { ok: false; error: ErrorDeSitio }>,
  texto = "",
): Promise<Respuesta<T>> {
  try {
    const r = await trabajo();
    if (r.ok) return { ok: true, dato: r.valor };
    return {
      ok: false,
      error:
        r.error === "VERSION_DESACTUALIZADA"
          ? errorDeCodigo("FISCAL_VERSION_DESACTUALIZADA")
          : errorAPublico(
              r.error === "SUCURSAL_FUERA_DE_ALCANCE"
                ? SIN_ALCANCE
                : ((r.error === "TEXTO_DEL_SITIO_INVALIDO" ? textoPasadoDeLargo(texto) : null) ??
                    traducirErrorDeCatalogo(r.error)),
              d.respuesta,
            ),
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

export function verElSitio(
  d: DependenciasDeSitioWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<SitioParaAdministrar>> {
  return responder(d, () => d.consultas().verSitio(contexto));
}

export function guardarElSitio(
  d: DependenciasDeSitioWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
) {
  const pedido = leer(GUARDAR, crudo);
  if (!pedido.ok) return Promise.resolve(NO_ES_UN_PEDIDO);
  const { sitioId, versionEsperada, ...contenido } = pedido.valor;
  return responder(
    d,
    () =>
      d.casosDeUso().guardarSitio(contexto, {
        id: sitioId,
        encabezado: contenido.encabezado,
        tituloDeSucursales: contenido.tituloDeSucursales ?? null,
        texto: contenido.texto ?? null,
        ...(versionEsperada === null ? {} : { versionEsperada }),
      }),
    contenido.texto ?? "",
  );
}

export function publicarElSitio(
  d: DependenciasDeSitioWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
) {
  const pedido = leer(PUBLICAR, crudo);
  if (!pedido.ok) return Promise.resolve(NO_ES_UN_PEDIDO);
  return responder(d, () => d.casosDeUso().publicarSitio(contexto, pedido.valor));
}

export function mostrarElAlojamiento(
  d: DependenciasDeSitioWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
) {
  const pedido = leer(ALOJAMIENTO, crudo);
  if (!pedido.ok) return Promise.resolve(NO_ES_UN_PEDIDO);
  return responder(d, () => d.casosDeUso().mostrarAlojamiento(contexto, pedido.valor));
}
