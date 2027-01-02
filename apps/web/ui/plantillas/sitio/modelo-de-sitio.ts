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

export type ContenidoEscrito = Readonly<{
  encabezado: string;
  tituloDeSucursales: string;
  texto: string;
}>;

/**
 * Lo escrito cuando la página vuelve con algo guardado distinto de lo que se estaba mirando. Campo por campo: el que la persona no tocó toma lo nuevo (guardar no puede
 * devolver lo viejo por encima de lo que escribió otra); el que tocó se conserva, y si además cambió lo guardado, `chocan` avisa antes de que lo pise.
 * `comoSeGuarda` es la forma en que el servidor dejaría lo escrito: así, el propio guardado (que recorta y normaliza) no se toma por un cambio ajeno.
 */
export function juntarConLoGuardado(
  base: ContenidoEscrito,
  escrito: ContenidoEscrito,
  guardado: ContenidoEscrito,
  comoSeGuarda: Readonly<Record<keyof ContenidoEscrito, (valor: string) => string>>,
): Readonly<{ escrito: ContenidoEscrito; chocan: boolean }> {
  let chocan = false;
  const campo = (clave: keyof ContenidoEscrito): string => {
    const mio = escrito[clave];
    if (mio === base[clave] || comoSeGuarda[clave](mio) === guardado[clave]) return guardado[clave];
    if (guardado[clave] !== base[clave]) chocan = true;
    return mio;
  };
  const juntado = {
    encabezado: campo("encabezado"),
    tituloDeSucursales: campo("tituloDeSucursales"),
    texto: campo("texto"),
  };
  return { escrito: juntado, chocan };
}

export function armarElSitio(
  dato: SitioDeLaPantalla,
  puedeAdministrar: boolean,
  rutaDelPortal: string,
  /** Sin Reservas activo no hay tipos de habitación que mostrar: la parte no sale. */
  conReservas: boolean,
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
    alojamiento: conReservas
      ? {
          boton: texto(
            d,
            sitio?.mostrarAlojamiento === true
              ? "sitio.ocultar_alojamiento"
              : "sitio.mostrar_alojamiento",
          ),
          sinNada: hayAlojamiento ? null : texto(d, "sitio.sin_alojamiento"),
        }
      : null,
    formulario: {
      guardado,
      encabezado: texto(d, "sitio.campo.encabezado"),
      tituloDeSucursales: texto(d, "sitio.campo.titulo_de_sucursales"),
      texto: texto(d, "sitio.campo.texto"),
      /** Con los marcadores `{usados}` y `{maximo}`: los completa el campo mientras se escribe. */
      contador: texto(d, "sitio.contador", { usados: "{usados}", maximo: "{maximo}" }),
      noSirve: texto(d, "sitio.no_sirve"),
      /** Con el marcador `{signo}`: lo completa el campo. */
      noSePuedeUsar: texto(d, "sitio.no_se_puede_usar", { signo: "{signo}" }),
      noPuedeEmpezar: texto(d, "sitio.no_puede_empezar", { signo: "{signo}" }),
      /** Con el marcador `{campo}`. */
      invisible: texto(d, "sitio.caracter_invisible", { campo: "{campo}" }),
      /** Con `{campo}`, `{n}` y `{maximo}`. */
      demasiadoLargo: texto(d, "sitio.demasiado_largo", {
        campo: "{campo}",
        n: "{n}",
        maximo: "{maximo}",
      }),
      faltaEspacio: texto(d, "sitio.falta_espacio"),
      sinGuardar: texto(d, "sitio.sin_guardar"),
      otroGuardo: texto(d, "sitio.otro_guardo"),
      otroCambio: texto(d, "sitio.otro_cambio"),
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
