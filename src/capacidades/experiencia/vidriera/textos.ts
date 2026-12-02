import { texto } from "../../vocabulario/vocabulario";
import type { DiccionarioResuelto } from "../../vocabulario/vocabulario";

/**
 * Los textos de la carta pública, ya resueltos para pintar (capa 5 recibe texto, no claves: [01] §3.2). Son
 * cadenas planas para poder cruzar del servidor al navegador; los que llevan un marcador (`{cantidad}`,
 * `{texto}`) lo completa la pantalla con el dato, como TEXTO.
 */
export type TextosDeVidriera = Readonly<{
  buscarEtiqueta: string;
  buscarUnResultado: string;
  /** Con el marcador `{cantidad}`. */
  buscarResultados: string;
  /** Con el marcador `{texto}`. */
  buscarSinResultados: string;
  buscarLimpiar: string;
  indiceTitulo: string;
  indiceIr: string;
  agotado: string;
  precios: string;
  cerrar: string;
  volver: string;
  verTodaLaVidriera: string;
  compartir: string;
  enlaceCopiado: string;
  enlaceNoCopiado: string;
  productoNoEsta: string;
  /** Con el marcador `{grupo}`: el título del grupo de opciones del producto. */
  conAEleccion: string;
  precioConIva: string;
  libroDesliza: string;
  libroIndice: string;
  /** Con los marcadores `{n}` y `{m}`. */
  libroSeccionNDeM: string;
  libroAnterior: string;
  libroSiguiente: string;
  libroMenu: string;
  guiaTitulo: string;
  guiaSubtitulo: string;
  guiaEnlace: string;
  libroRedInstagram: string;
  libroRedWhatsapp: string;
  libroRedUbicacion: string;
  libroRedFacebook: string;
}>;

export function textosDeVidriera(diccionario: DiccionarioResuelto): TextosDeVidriera {
  const t = (clave: Parameters<typeof texto>[1]) => texto(diccionario, clave);
  return {
    buscarEtiqueta: t("vidriera.buscar.etiqueta"),
    buscarUnResultado: t("vidriera.buscar.un_resultado"),
    // Los marcadores se dejan a la vista: el dato lo pone la pantalla, no el vocabulario.
    buscarResultados: t("vidriera.buscar.resultados"),
    buscarSinResultados: t("vidriera.buscar.sin_resultados"),
    buscarLimpiar: t("vidriera.buscar.limpiar"),
    indiceTitulo: t("vidriera.indice.titulo"),
    indiceIr: t("vidriera.indice.ir"),
    agotado: t("vidriera.producto.agotado"),
    precios: t("vidriera.producto.precios"),
    cerrar: t("vidriera.producto.cerrar"),
    volver: t("vidriera.producto.volver"),
    verTodaLaVidriera: t("vidriera.producto.ver_toda"),
    compartir: t("vidriera.producto.compartir"),
    enlaceCopiado: t("vidriera.producto.enlace_copiado"),
    enlaceNoCopiado: t("vidriera.producto.enlace_no_copiado"),
    productoNoEsta: t("vidriera.producto.no_esta"),
    conAEleccion: t("vidriera.producto.con_a_eleccion"),
    precioConIva: t("vidriera.pie.iva"),
    libroDesliza: t("vidriera.libro.desliza"),
    libroIndice: t("vidriera.libro.indice"),
    libroSeccionNDeM: t("vidriera.libro.seccion_n_de_m"),
    libroAnterior: t("vidriera.libro.anterior"),
    libroSiguiente: t("vidriera.libro.siguiente"),
    libroMenu: t("vidriera.libro.menu"),
    guiaTitulo: t("vidriera.guia.titulo"),
    guiaSubtitulo: t("vidriera.guia.subtitulo"),
    guiaEnlace: t("vidriera.guia.enlace"),
    libroRedInstagram: t("vidriera.libro.red_instagram"),
    libroRedWhatsapp: t("vidriera.libro.red_whatsapp"),
    libroRedUbicacion: t("vidriera.libro.red_ubicacion"),
    libroRedFacebook: t("vidriera.libro.red_facebook"),
  };
}
