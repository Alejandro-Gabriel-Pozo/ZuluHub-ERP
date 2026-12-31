import {
  CARA_POR_DEFECTO,
  CARAS_DE_VIDRIERA,
} from "../../../../../src/capacidades/experiencia/vidriera/caras";
import { PALETAS_DE_LA_CARTA } from "../../../../../src/capacidades/experiencia/vidriera/color-de-la-vidriera";
import {
  MODELO_DE_RESERVA,
  MODELOS_ELEGIBLES_EN_LA_PANTALLA,
} from "../../../../../src/capacidades/experiencia/vidriera/modelos";
import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * El modelo de vista de la pantalla «Carta en línea» (C1; maqueta aprobada `carta-en-linea.html`, filas 60 y 70 de `decisiones-del-dueno-2026-11.md`): de lo que entrega la composición, lo que se ve
 * y NADA más. Puro: sin React ni servidor. Los textos salen del catálogo (`catalogo.carta.*`, con su fuente en `catalogo-catalogo.ts`); no se arma ningún texto nuevo, solo se eligen los aprobados.
 *
 * Reglas (cada una con su prueba en `test/web/carta-en-linea-modelo.test.ts`):
 *  - **Lo que cambia algo sale solo si la persona puede** (`ofertaDeLaCartaEnLinea`, solo una ayuda: el guard decide): sin permiso los botones salen apagados. Todo lo que no sea exactamente `true` cierra.
 *  - **Poner y sacar piden confirmación** (DEC-CAT-047): el título dice qué pasa; sacar agrega que quien escanee el QR no la va a ver.
 *  - **«Poner en línea» sale apagado sin ningún producto que salga** (maqueta, «Supuestos»: el contador explica; la regla la vuelve a decidir el servidor). Sin carta guardada no hay estado ni botón.
 *  - **Los motivos de que un producto no salga se muestran con su cantidad, solo los que tienen alguno** (maqueta: «Sin precio», «Sin sección», «Desactivado», «Oculto»).
 *  - **«No disponible»** se dice bajo la dirección cuando la carta está fuera de línea (lo que ve quien abre la dirección).
 *  - **«Ver» abre la carta pública solo con una dirección completa** (`https://…`): sin carta o sin host no sale (DEC-CAT-048).
 *  - **Cara, color y logo (V1) se apagan sin permiso de editar** (todo lo que no sea exactamente `true` cierra). La cara sin elegir muestra la de siempre; el color sin elegir es «Usar lo de la empresa»,
 *    uno de las seis paletas es esa paleta y cualquier otro es «Otro color» con su valor; el logo es la dirección guardada o vacío.
 */

/** La pantalla y su única dirección. SUPUESTO (DEC-0547): la maqueta no fija la ruta; sigue el patrón de `/catalogo/secciones`. Revertir: cambiar esta constante y la carpeta de la página. */
export const RUTA_DE_LA_CARTA_EN_LINEA = "/catalogo/carta-en-linea";

/** Lo que entrega la composición (la misma forma, sin importar de dónde venga; la UI no importa los módulos). */
export type CartaEnLineaDeLaPantalla = Readonly<{
  carta: Readonly<{
    id: string;
    nombre: string;
    rubro: string | null;
    lugar: string | null;
    estado: "EN_LINEA" | "FUERA_DE_LINEA";
    version: number;
    /** El mensaje de la portada del Libro (DEC-CAT-004). */
    mensajeDePortada?: string | null;
    /** El modelo guardado (Lista o Libro; DEC-CAT-004). */
    modelo?: string | null;
    /** La identidad elegida: `null` es «sin elegir». El logo, como la dirección guardada. */
    cara: string | null;
    colorPropio: string | null;
    logo: string | null;
    /** DEC-CAT-017 a 019: el nombre elegido de la dirección, la portada (como la dirección guardada) y los enlaces de las redes (WhatsApp, solo el número). Ausentes = sin cargar. */
    nombreDeDireccion?: string | null;
    portada?: string | null;
    redes?: Readonly<
      Partial<Record<"instagram" | "whatsapp" | "ubicacion" | "facebook", string | null>>
    >;
  }> | null;
  direccion: string | null;
  qrSvg: string | null;
  salen: number;
  faltan: Readonly<{
    sinPrecio: number;
    sinSeccion: number;
    desactivados: number;
    ocultos: number;
  }>;
}>;

export type OfertaDeLaCarta = Readonly<{ guardar: boolean; poner: boolean; sacar: boolean }>;

export type CartaEnLineaArmada = Readonly<{
  /** «En línea» / «Fuera de línea»; `null` si la sucursal todavía no tiene carta. */
  estado: Readonly<{ enLinea: boolean; texto: string }> | null;
  /** «Poner en línea» / «Sacar de línea»; `null` sin carta. */
  alternar: Readonly<{
    estadoPedido: "EN_LINEA" | "FUERA_DE_LINEA";
    texto: string;
    apagado: boolean;
    /** La confirmación antes de enviar (DEC-CAT-047): sacar avisa lo del QR y confirma en rojo; poner no lleva aviso. */
    confirmacion: Readonly<{
      titulo: string;
      aviso: string | null;
      cancelar: string;
      cerrar: string;
    }>;
  }> | null;
  /** «Salen 12 productos» / «Sale 1 producto». */
  contador: string;
  motivos: readonly Readonly<{ texto: string; cantidad: number }>[];
  formulario: Readonly<{
    nombre: Readonly<{ etiqueta: string; valorInicial: string }>;
    rubro: Readonly<{ etiqueta: string; valorInicial: string }>;
    lugar: Readonly<{ etiqueta: string; valorInicial: string }>;
    /** El mensaje de portada del Libro (opcional, hasta 60). */
    mensaje: Readonly<{ etiqueta: string; valorInicial: string }>;
    /** Cómo termina la dirección elegida (DEC-CAT-017); vacío = la dirección del código. */
    nombreDeDireccion: Readonly<{ etiqueta: string; valorInicial: string }>;
    /** Las cuatro redes (DEC-CAT-019), en el orden del Libro; cada una con su nombre de campo y el enlace guardado (WhatsApp, el número). */
    redes: readonly Readonly<{
      red: "instagram" | "whatsapp" | "ubicacion" | "facebook";
      etiqueta: string;
      valorInicial: string;
    }>[];
    /** Cara, color y logo: se ven apagados sin permiso de editar. */
    identidad: Readonly<{
      apagada: boolean;
      /** El modelo de la carta (DEC-CAT-004): Lista o Libro; el servidor exige la función del plan al elegir Libro. */
      modelo: Readonly<{
        etiqueta: string;
        valorInicial: string;
        opciones: readonly Readonly<{ valor: string; etiqueta: string }>[];
      }>;
      cara: Readonly<{
        etiqueta: string;
        valorInicial: string;
        opciones: readonly Readonly<{ valor: string; etiqueta: string }>[];
      }>;
      color: Readonly<{
        etiqueta: string;
        /** `""` usar lo de la empresa, el `#rrggbb` de una paleta u `OTRO_COLOR`. */
        valorInicial: string;
        opciones: readonly Readonly<{ valor: string; etiqueta: string }>[];
        otro: Readonly<{ etiqueta: string; valorInicial: string }>;
        colorInvalido: string;
        contrasteAviso: string;
      }>;
      logo: Readonly<{
        etiqueta: string;
        direccion: Readonly<{ etiqueta: string; valorInicial: string }>;
        quitar: string;
        direccionNoSirve: string;
      }>;
      /** La imagen de portada del Libro (DEC-CAT-018): la dirección guardada, con los mismos textos del logo para quitarla y para avisar que no sirve. */
      portada: Readonly<{
        etiqueta: string;
        direccion: Readonly<{ etiqueta: string; valorInicial: string }>;
        quitar: string;
        direccionNoSirve: string;
      }>;
    }>;
    guardar: string;
    puedeGuardar: boolean;
  }>;
  /** «Ver» (DEC-CAT-048): abre la carta pública en otra pestaña, desde cualquier chip. `null` sin carta o sin dirección completa (sin host no hay adónde ir). */
  ver: Readonly<{ texto: string; href: string }> | null;
  /** El primer chip, «Portada» (DEC-CAT-048). */
  portada: string;
  /** La dirección y el QR; `null` mientras no hay carta guardada. */
  direccion: Readonly<{
    titulo: string;
    valor: string;
    copiar: string;
    copiado: string;
    descargar: string;
    qrSvg: string | null;
    /** «No disponible»: lo que ve quien abre la dirección mientras la carta está fuera de línea; `null` en línea. */
    noDisponible: string | null;
  }> | null;
}>;

const puede = (valor: boolean | undefined): boolean => valor === true;

/** El valor de «Otro color» en el desplegable (el de las paletas es su `#rrggbb`). */
export const OTRO_COLOR = "otro";

const TEXTO_DEL_MODELO: Readonly<
  Record<(typeof MODELOS_ELEGIBLES_EN_LA_PANTALLA)[number], ClaveDeTexto>
> = { LISTA: "catalogo.carta.modelo_lista", LIBRO: "catalogo.carta.modelo_libro" };

/** Las cuatro redes de la carta, en el orden del Libro; el rótulo de cada campo es el mismo texto que da nombre al ícono (`vidriera.libro.red_*`, DEC-CAT-016): un solo texto por red. */
const REDES_DEL_FORMULARIO: readonly Readonly<{
  red: "instagram" | "whatsapp" | "ubicacion" | "facebook";
  clave: ClaveDeTexto;
}>[] = [
  { red: "instagram", clave: "vidriera.libro.red_instagram" },
  { red: "whatsapp", clave: "vidriera.libro.red_whatsapp" },
  { red: "ubicacion", clave: "vidriera.libro.red_ubicacion" },
  { red: "facebook", clave: "vidriera.libro.red_facebook" },
];

const TEXTO_DE_LA_CARA: Readonly<Record<(typeof CARAS_DE_VIDRIERA)[number], ClaveDeTexto>> = {
  DIA: "catalogo.carta.cara_dia",
  BOLICHE: "catalogo.carta.cara_boliche",
  NOCHE: "catalogo.carta.cara_noche",
};
export const TEXTO_DE_LA_PALETA: Readonly<
  Record<(typeof PALETAS_DE_LA_CARTA)[number]["clave"], ClaveDeTexto>
> = {
  azul: "catalogo.carta.paleta_azul",
  verde: "catalogo.carta.paleta_verde",
  bordo: "catalogo.carta.paleta_bordo",
  tostado: "catalogo.carta.paleta_tostado",
  negro: "catalogo.carta.paleta_negro",
  violeta: "catalogo.carta.paleta_violeta",
};

/** Qué muestra el desplegable de colores para lo guardado: nada, una paleta o «otro». */
export function paletaDe(colorPropio: string | null): string {
  if (colorPropio === null) return "";
  return PALETAS_DE_LA_CARTA.some((p) => p.hex === colorPropio) ? colorPropio : OTRO_COLOR;
}

export function armarLaCartaEnLinea(
  dato: CartaEnLineaDeLaPantalla,
  oferta: OfertaDeLaCarta,
  d: DiccionarioResuelto = {},
): CartaEnLineaArmada {
  const { carta } = dato;
  const enLinea = carta?.estado === "EN_LINEA";
  const motivos = [
    { texto: texto(d, "catalogo.precio.sin_precio"), cantidad: dato.faltan.sinPrecio },
    { texto: texto(d, "catalogo.carta.sin_seccion"), cantidad: dato.faltan.sinSeccion },
    { texto: texto(d, "catalogo.estado.desactivado"), cantidad: dato.faltan.desactivados },
    { texto: texto(d, "catalogo.carta.oculto"), cantidad: dato.faltan.ocultos },
  ].filter((m) => m.cantidad > 0);
  return {
    estado:
      carta === null
        ? null
        : {
            enLinea,
            texto: texto(d, enLinea ? "catalogo.carta.en_linea" : "catalogo.carta.fuera_de_linea"),
          },
    alternar:
      carta === null
        ? null
        : {
            estadoPedido: enLinea ? "FUERA_DE_LINEA" : "EN_LINEA",
            texto: texto(d, enLinea ? "catalogo.carta.sacar" : "catalogo.carta.poner"),
            apagado: enLinea ? !puede(oferta.sacar) : !puede(oferta.poner) || dato.salen === 0,
            confirmacion: {
              titulo: texto(
                d,
                enLinea ? "catalogo.carta.sacar_titulo" : "catalogo.carta.poner_titulo",
              ),
              aviso: enLinea ? texto(d, "catalogo.carta.sacar_aviso") : null,
              cancelar: texto(d, "catalogo.accion.cancelar"),
              cerrar: texto(d, "vidriera.producto.cerrar"),
            },
          },
    contador:
      dato.salen === 1
        ? texto(d, "catalogo.carta.sale_uno")
        : texto(d, "catalogo.carta.salen", { cantidad: String(dato.salen) }),
    motivos,
    formulario: {
      nombre: { etiqueta: texto(d, "catalogo.dato.nombre"), valorInicial: carta?.nombre ?? "" },
      rubro: { etiqueta: texto(d, "catalogo.carta.rubro"), valorInicial: carta?.rubro ?? "" },
      lugar: { etiqueta: texto(d, "catalogo.carta.lugar"), valorInicial: carta?.lugar ?? "" },
      mensaje: {
        etiqueta: texto(d, "catalogo.carta.mensaje_de_portada"),
        valorInicial: carta?.mensajeDePortada ?? "",
      },
      nombreDeDireccion: {
        etiqueta: texto(d, "catalogo.carta.nombre_de_direccion"),
        valorInicial: carta?.nombreDeDireccion ?? "",
      },
      redes: REDES_DEL_FORMULARIO.map(({ red, clave }) => ({
        red,
        etiqueta: texto(d, clave),
        valorInicial: carta?.redes?.[red] ?? "",
      })),
      identidad: {
        apagada: !puede(oferta.guardar),
        modelo: {
          etiqueta: texto(d, "catalogo.carta.modelo"),
          valorInicial:
            MODELOS_ELEGIBLES_EN_LA_PANTALLA.find((m) => m === carta?.modelo) ?? MODELO_DE_RESERVA,
          opciones: MODELOS_ELEGIBLES_EN_LA_PANTALLA.map((m) => ({
            valor: m,
            etiqueta: texto(d, TEXTO_DEL_MODELO[m]),
          })),
        },
        cara: {
          etiqueta: texto(d, "catalogo.carta.cara"),
          valorInicial: carta?.cara ?? CARA_POR_DEFECTO,
          opciones: CARAS_DE_VIDRIERA.map((cara) => ({
            valor: cara,
            etiqueta: texto(d, TEXTO_DE_LA_CARA[cara]),
          })),
        },
        color: {
          etiqueta: texto(d, "catalogo.carta.colores"),
          valorInicial: paletaDe(carta?.colorPropio ?? null),
          opciones: [
            { valor: "", etiqueta: texto(d, "catalogo.carta.usar_empresa") },
            ...PALETAS_DE_LA_CARTA.map((p) => ({
              valor: p.hex,
              etiqueta: texto(d, TEXTO_DE_LA_PALETA[p.clave]),
            })),
            { valor: OTRO_COLOR, etiqueta: texto(d, "catalogo.carta.otro_color") },
          ],
          otro: {
            etiqueta: texto(d, "catalogo.carta.otro_color"),
            valorInicial:
              paletaDe(carta?.colorPropio ?? null) === OTRO_COLOR ? (carta?.colorPropio ?? "") : "",
          },
          colorInvalido: texto(d, "catalogo.carta.color_invalido"),
          contrasteAviso: texto(d, "catalogo.carta.contraste_aviso"),
        },
        logo: {
          etiqueta: texto(d, "catalogo.carta.logo"),
          direccion: {
            etiqueta: texto(d, "catalogo.carta.direccion_de_la_imagen"),
            valorInicial: carta?.logo ?? "",
          },
          quitar: texto(d, "catalogo.carta.quitar"),
          direccionNoSirve: texto(d, "catalogo.carta.direccion_no_sirve"),
        },
        portada: {
          etiqueta: texto(d, "catalogo.carta.portada"),
          direccion: {
            etiqueta: texto(d, "catalogo.carta.direccion_de_la_imagen"),
            valorInicial: carta?.portada ?? "",
          },
          quitar: texto(d, "catalogo.carta.quitar"),
          direccionNoSirve: texto(d, "catalogo.carta.direccion_no_sirve"),
        },
      },
      guardar: texto(d, "catalogo.accion.guardar"),
      puedeGuardar: puede(oferta.guardar),
    },
    ver:
      carta === null || dato.direccion === null || !dato.direccion.startsWith("https://")
        ? null
        : { texto: texto(d, "catalogo.carta.ver"), href: dato.direccion },
    portada: texto(d, "catalogo.carta.parte_portada"),
    direccion:
      carta === null || dato.direccion === null
        ? null
        : {
            titulo: texto(d, "catalogo.carta.direccion"),
            valor: dato.direccion,
            copiar: texto(d, "catalogo.accion.copiar"),
            copiado: texto(d, "vidriera.producto.enlace_copiado"),
            descargar: texto(d, "catalogo.carta.descargar_qr"),
            qrSvg: dato.qrSvg,
            noDisponible: enLinea ? null : texto(d, "catalogo.carta.no_disponible"),
          },
  };
}
