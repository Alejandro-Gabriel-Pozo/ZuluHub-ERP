import { PALETAS_DE_LA_CARTA } from "../../../../../src/capacidades/experiencia/vidriera/color-de-la-carta";
import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { OTRO_COLOR, TEXTO_DE_LA_PALETA, paletaDe } from "../carta/modelo-de-carta-en-linea";

/**
 * El modelo de vista de la pantalla «Portal» de la empresa (maqueta aprobada `portal-de-la-empresa.html`): de lo que entrega la composición, lo que se ve y NADA más. Puro: sin React ni servidor.
 * Los textos salen del catálogo (los nuevos, `portal.*`, de `catalogo-portal.ts`; el resto se reusa de la carta); no se arma ningún texto nuevo. Reglas (cada una con su prueba en `test/web/portal-modelo.test.ts`):
 *  - **Lo que cambia algo sale solo si la persona puede** (`ofertaDelPortal`, solo una ayuda: el guard decide): sin permiso todo se ve apagado y «Guardar» sale apagado.
 *  - **La imagen es de la variante B**: con la A no se ofrece (y no viaja, así que se conserva la que ya tiene el portal).
 *  - **Quitar el logo lo saca del portal y «Volver a mostrar» lo devuelve** (un solo interruptor); el estado quitado no lleva texto propio.
 *  - **Los tres colores**: «Usar lo de la empresa», una de las seis paletas u «Otro color»; sin elegir es lo de la empresa.
 */

/** La pantalla y su única dirección. SUPUESTO (DEC-CAT-008): hermana de «Carta en línea», que sigue el patrón de `/catalogo/secciones`. Revertir: cambiar esta constante y la carpeta de la página. */
export const RUTA_DEL_PORTAL = "/catalogo/portal";

/** Lo que entrega la composición (la misma forma, sin importar de dónde venga; la UI no importa los módulos). */
export type PortalDeLaPantalla = Readonly<{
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
}>;

export type OfertaDelPortal = Readonly<{ guardar: boolean }>;

type Opciones = readonly Readonly<{ valor: string; etiqueta: string }>[];

export type ColorArmado = Readonly<{
  /** Cómo viaja el color elegido al servidor. */
  nombre: "colorEncabezado" | "colorPagina" | "colorDetras";
  etiqueta: string;
  /** `""` usar lo de la empresa, el `#rrggbb` de una paleta u `OTRO_COLOR`. */
  valorInicial: string;
  opciones: Opciones;
  otro: Readonly<{ etiqueta: string; valorInicial: string }>;
}>;

export type PortalArmado = Readonly<{
  /** `null` si la empresa todavía no tiene portal (se crea al guardar). */
  existe: boolean;
  formulario: Readonly<{
    apagado: boolean;
    variante: Readonly<{ etiqueta: string; valorInicial: string; opciones: Opciones }>;
    aspecto: string;
    linea: Readonly<{ etiqueta: string; valorInicial: string }>;
    titulo: Readonly<{ etiqueta: string; valorInicial: string }>;
    colores: Readonly<{ etiqueta: string; campos: readonly ColorArmado[] }>;
    colorInvalido: string;
    contrasteAviso: string;
    logo: Readonly<{
      etiqueta: string;
      visibleInicial: boolean;
      quitar: string;
      volverAMostrar: string;
    }>;
    imagen: Readonly<{
      etiqueta: string;
      valorInicial: string;
      direccionNoSirve: string;
      quitar: string;
    }>;
    guardar: string;
    puedeGuardar: boolean;
  }>;
}>;

const puede = (valor: boolean | undefined): boolean => valor === true;

/** La variante con la que arranca la pantalla: la guardada si es una de las dos, y la A (la de siempre) si el portal todavía no existe. */
const VARIANTE_POR_DEFECTO = "A";

const COLORES: readonly Readonly<{
  nombre: ColorArmado["nombre"];
  etiqueta: ClaveDeTexto;
  de: (p: PortalDeLaPantalla) => string | null;
}>[] = [
  {
    nombre: "colorEncabezado",
    etiqueta: "portal.enc",
    de: (p) => p.colorEncabezado,
  },
  {
    nombre: "colorPagina",
    etiqueta: "portal.pag",
    de: (p) => p.colorPagina,
  },
  {
    nombre: "colorDetras",
    etiqueta: "portal.detras",
    de: (p) => p.colorDetras,
  },
];

export function armarElPortal(
  portal: PortalDeLaPantalla | null,
  oferta: OfertaDelPortal,
  d: DiccionarioResuelto = {},
): PortalArmado {
  const opcionesDeColor: Opciones = [
    { valor: "", etiqueta: texto(d, "catalogo.carta.usar_empresa") },
    ...PALETAS_DE_LA_CARTA.map((p) => ({
      valor: p.hex,
      etiqueta: texto(d, TEXTO_DE_LA_PALETA[p.clave]),
    })),
    { valor: OTRO_COLOR, etiqueta: texto(d, "catalogo.carta.otro_color") },
  ];
  const variante =
    portal?.variante === "B" || portal?.variante === "A" ? portal.variante : VARIANTE_POR_DEFECTO;
  return {
    existe: portal !== null,
    formulario: {
      apagado: !puede(oferta.guardar),
      variante: {
        etiqueta: texto(d, "portal.titulo"),
        valorInicial: variante,
        opciones: [
          { valor: "A", etiqueta: texto(d, "portal.modelo_a") },
          { valor: "B", etiqueta: texto(d, "portal.modelo_b") },
        ],
      },
      aspecto: texto(d, "portal.aspecto"),
      linea: { etiqueta: texto(d, "portal.linea"), valorInicial: portal?.lineaSuperior ?? "" },
      titulo: { etiqueta: texto(d, "portal.tit"), valorInicial: portal?.titulo ?? "" },
      colores: {
        etiqueta: texto(d, "catalogo.carta.colores"),
        campos: COLORES.map((c) => {
          const guardado = portal === null ? null : c.de(portal);
          const paleta = paletaDe(guardado);
          return {
            nombre: c.nombre,
            etiqueta: texto(d, c.etiqueta),
            valorInicial: paleta,
            opciones: opcionesDeColor,
            otro: {
              etiqueta: texto(d, "catalogo.carta.otro_color"),
              valorInicial: paleta === OTRO_COLOR ? (guardado ?? "") : "",
            },
          };
        }),
      },
      colorInvalido: texto(d, "catalogo.carta.color_invalido"),
      contrasteAviso: texto(d, "catalogo.carta.contraste_aviso"),
      logo: {
        etiqueta: texto(d, "catalogo.carta.logo"),
        visibleInicial: portal?.logoVisible ?? true,
        quitar: texto(d, "catalogo.carta.quitar"),
        volverAMostrar: texto(d, "portal.mostrar"),
      },
      imagen: {
        etiqueta: texto(d, "catalogo.carta.direccion_de_la_imagen"),
        valorInicial: portal?.imagen ?? "",
        direccionNoSirve: texto(d, "catalogo.carta.direccion_no_sirve"),
        quitar: texto(d, "catalogo.carta.quitar"),
      },
      guardar: texto(d, "catalogo.accion.guardar"),
      puedeGuardar: puede(oferta.guardar),
    },
  };
}
