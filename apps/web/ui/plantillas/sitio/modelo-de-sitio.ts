import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";

/** El modelo de vista de «Sitio»: de lo que entrega la consulta, lo que se ve y nada más. Puro. Sin textos propios: todos salen del catálogo. */
export const RUTA_DEL_SITIO = "/catalogo/sitio";

export type SitioDeLaPantalla = Readonly<{
  sitio: Readonly<{
    encabezado: string;
    tituloDeSucursales: string | null;
    texto: string | null;
    publicado: boolean;
    mostrarAlojamiento: boolean;
  }> | null;
  host: string | null;
  tarjetasVisibles: number;
  hayAlojamiento: boolean;
}>;

type ContenidoEscrito = Readonly<{
  encabezado: string;
  tituloDeSucursales: string;
  texto: string;
}>;

export function armarElSitio(
  dato: SitioDeLaPantalla,
  puedeAdministrar: boolean,
  rutaDelPortal: string,
  d: DiccionarioResuelto = {},
) {
  const { sitio, host, tarjetasVisibles, hayAlojamiento } = dato;
  const guardado: ContenidoEscrito = {
    encabezado: sitio?.encabezado ?? "",
    tituloDeSucursales: sitio?.tituloDeSucursales ?? "",
    texto: sitio?.texto ?? "",
  };
  const publicado = sitio?.publicado ?? false;
  return {
    puedeAdministrar,
    estado: {
      publicado,
      rotulo: texto(d, publicado ? "sitio.publicado" : "sitio.no_publicado"),
      direccion:
        host === null ? null : { etiqueta: texto(d, "sitio.direccion"), href: `https://${host}` },
      sinDireccion: host === null ? texto(d, "sitio.sin_direccion") : null,
      faltaTitulo: sitio === null ? texto(d, "sitio.falta_titulo") : null,
      boton: texto(d, publicado ? "sitio.despublicar" : "sitio.publicar"),
    },
    alojamiento: {
      boton: texto(
        d,
        sitio?.mostrarAlojamiento === true
          ? "sitio.ocultar_alojamiento"
          : "sitio.mostrar_alojamiento",
      ),
      sinNada: hayAlojamiento ? null : texto(d, "sitio.sin_alojamiento"),
    },
    formulario: {
      guardado,
      encabezado: texto(d, "sitio.campo.encabezado"),
      tituloDeSucursales: texto(d, "sitio.campo.titulo_de_sucursales"),
      texto: texto(d, "sitio.campo.texto"),
      /** Con los marcadores `{usados}` y `{maximo}`: los completa el campo mientras se escribe. */
      contador: texto(d, "sitio.contador", { usados: "{usados}", maximo: "{maximo}" }),
      noSirve: texto(d, "sitio.no_sirve"),
      otroGuardo: texto(d, "sitio.otro_guardo"),
      guardadoPorOtro: texto(d, "sitio.guardado_por_otro"),
      guardar: texto(d, "catalogo.accion.guardar"),
    },
    tarjetas: {
      texto: texto(d, tarjetasVisibles === 0 ? "sitio.sin_tarjetas" : "sitio.tarjetas"),
      enlace: { href: rutaDelPortal, texto: texto(d, "portal.titulo") },
    },
  };
}

export type SitioArmado = ReturnType<typeof armarElSitio>;
