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
  /** Las sucursales activas que quien mira puede ver, y si su carta está en línea. */
  sucursales: readonly Readonly<{ id: string; nombre: string; cartaEnLinea: boolean }>[];
  tarjetas: readonly TarjetaDelPortal[];
  zonas: readonly ZonaDelPortal[];
}>;

/** Una tarjeta del portal tal como viaja al servidor (y como llega de él). */
export type TarjetaDelPortal = Readonly<{
  sucursalId: string;
  orden: number;
  visible: boolean;
  nombre: string | null;
  telefono: string | null;
  foto: string | null;
}>;

/** Una zona del portal: porcentajes como texto decimal con punto (`"12.50"`), nunca números de coma flotante. */
export type ZonaDelPortal = Readonly<{
  id: string;
  sucursalId: string;
  x: string;
  y: string;
  ancho: string;
  alto: string;
  visible: boolean;
}>;

/** Lo que se edita de UNA sucursal: su tarjeta (variante A) y su zona (variante B). Los porcentajes se escriben con coma decimal. */
export type FilaDeSucursal = Readonly<{
  sucursalId: string;
  nombre: string;
  /** Sin carta en línea no hay tarjeta ni zona: la fila solo avisa «Fuera de línea». */
  enLinea: boolean;
  tarjetaVisible: boolean;
  tarjetaNombre: string;
  tarjetaTelefono: string;
  tarjetaFoto: string;
  /** `null` si la sucursal todavía no tiene zona: el formulario le pone una clave nueva al abrirse. */
  zonaId: string | null;
  zonaVisible: boolean;
  zonaX: string;
  zonaY: string;
  zonaAncho: string;
  zonaAlto: string;
  /** Los nombres de «Subir» y «Bajar» con la sucursal (texto ya resuelto: a un componente de cliente no se le pasan funciones). */
  subir: string;
  bajar: string;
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
    sucursales: Readonly<{
      etiqueta: string;
      filas: readonly FilaDeSucursal[];
      /** Lo que ya tiene el portal de sucursales que acá no se editan (fuera de línea o fuera de tu alcance): se manda tal cual para no perderlo. */
      conservadas: Readonly<{
        tarjetas: readonly TarjetaDelPortal[];
        zonas: readonly ZonaDelPortal[];
      }>;
      fueraDeLinea: string;
      nombre: string;
      telefono: string;
      foto: string;
      izquierda: string;
      arriba: string;
      ancho: string;
      alto: string;
      ocultar: string;
      oculto: string;
      volverAMostrar: string;
      vistaPrevia: string;
    }>;
    guardar: string;
    puedeGuardar: boolean;
  }>;
}>;

/** De texto con punto (`"12.50"`) a como se escribe en pantalla (`"12,50"`). */
export const aComa = (t: string): string => t.replace(".", ",");
/** De lo escrito (`"12,5"`) al texto con punto que entiende el servidor; no valida: lo decide el servidor. */
export const aPunto = (t: string): string => t.trim().replace(",", ".");

const filaDe = (
  d: DiccionarioResuelto,
  s: PortalDeLaPantalla["sucursales"][number],
  t: TarjetaDelPortal | undefined,
  z: ZonaDelPortal | undefined,
): FilaDeSucursal => ({
  sucursalId: s.id,
  nombre: s.nombre,
  enLinea: s.cartaEnLinea,
  tarjetaVisible: t?.visible ?? true,
  tarjetaNombre: t?.nombre ?? "",
  tarjetaTelefono: t?.telefono ?? "",
  tarjetaFoto: t?.foto ?? "",
  zonaId: z?.id ?? null,
  zonaVisible: z?.visible ?? true,
  zonaX: z === undefined ? "" : aComa(z.x),
  zonaY: z === undefined ? "" : aComa(z.y),
  zonaAncho: z === undefined ? "" : aComa(z.ancho),
  zonaAlto: z === undefined ? "" : aComa(z.alto),
  subir: texto(d, "catalogo.seccion.subir", { nombre: s.nombre }),
  bajar: texto(d, "catalogo.seccion.bajar", { nombre: s.nombre }),
});

/** Las filas en el orden de las tarjetas guardadas y, después, las sucursales que todavía no tienen tarjeta en el orden en que llegan. */
export function armarLasFilas(
  portal: PortalDeLaPantalla | null,
  d: DiccionarioResuelto = {},
): readonly FilaDeSucursal[] {
  if (portal === null) return [];
  const tarjetas = new Map(portal.tarjetas.map((t) => [t.sucursalId, t]));
  const zonas = new Map(portal.zonas.map((z) => [z.sucursalId, z]));
  const conTarjeta = portal.sucursales
    .filter((s) => tarjetas.has(s.id))
    .sort((a, b) => (tarjetas.get(a.id)?.orden ?? 0) - (tarjetas.get(b.id)?.orden ?? 0));
  const sinTarjeta = portal.sucursales.filter((s) => !tarjetas.has(s.id));
  return [...conTarjeta, ...sinTarjeta].map((s) =>
    filaDe(d, s, tarjetas.get(s.id), zonas.get(s.id)),
  );
}

/** Lo guardado de sucursales que la pantalla no edita: no entran en las filas con carta en línea. */
function armarLasConservadas(
  portal: PortalDeLaPantalla | null,
): PortalArmado["formulario"]["sucursales"]["conservadas"] {
  if (portal === null) return { tarjetas: [], zonas: [] };
  const editables = new Set(portal.sucursales.filter((s) => s.cartaEnLinea).map((s) => s.id));
  return {
    tarjetas: portal.tarjetas.filter((t) => !editables.has(t.sucursalId)),
    zonas: portal.zonas.filter((z) => !editables.has(z.sucursalId)),
  };
}

/**
 * Lo que viaja de las sucursales: UNA tarjeta por sucursal con carta en línea (en el orden de la lista, que es el orden en el portal), una zona por sucursal con algún porcentaje escrito, y lo conservado tal
 * cual. Con la A y con la B se mandan las dos listas completas: cambiar de variante no pierde lo cargado en la otra. Los porcentajes salen con punto; lo que no es un porcentaje válido lo rechaza el servidor.
 */
export function armarElEnvioDeSucursales(
  filas: readonly FilaDeSucursal[],
  conservadas: PortalArmado["formulario"]["sucursales"]["conservadas"],
  idNuevoDeZona: (sucursalId: string) => string,
): Readonly<{ tarjetas: readonly TarjetaDelPortal[]; zonas: readonly ZonaDelPortal[] }> {
  const enLinea = filas.filter((f) => f.enLinea);
  const mayor = Math.max(-1, ...conservadas.tarjetas.map((t) => t.orden));
  return {
    tarjetas: [
      ...enLinea.map((f, i) => ({
        sucursalId: f.sucursalId,
        orden: mayor + 1 + i,
        visible: f.tarjetaVisible,
        nombre: f.tarjetaNombre,
        telefono: f.tarjetaTelefono,
        foto: f.tarjetaFoto,
      })),
      ...conservadas.tarjetas,
    ],
    zonas: [
      ...enLinea
        .filter((f) => [f.zonaX, f.zonaY, f.zonaAncho, f.zonaAlto].some((v) => v.trim() !== ""))
        .map((f) => ({
          id: f.zonaId ?? idNuevoDeZona(f.sucursalId),
          sucursalId: f.sucursalId,
          x: aPunto(f.zonaX),
          y: aPunto(f.zonaY),
          ancho: aPunto(f.zonaAncho),
          alto: aPunto(f.zonaAlto),
          visible: f.zonaVisible,
        })),
      ...conservadas.zonas,
    ],
  };
}

const PORCENTAJE_ESCRITO = /^(\d{1,3})(?:[.,](\d{1,2}))?$/;

/** Un porcentaje escrito, para dibujarlo en la vista previa (el CSS lo toma como texto): `null` si no se puede dibujar. NO decide qué se guarda: eso lo decide el servidor. */
const porcentajeParaDibujar = (t: string): string | null => {
  const m = PORCENTAJE_ESCRITO.exec(t.trim());
  if (m === null) return null;
  return Number(m[1]) > 100 ? null : `${m[1] ?? ""}${m[2] === undefined ? "" : `.${m[2]}`}`;
};

export type VistaPreviaArmada = Readonly<{
  tarjetas: readonly Readonly<{
    sucursalId: string;
    nombre: string;
    telefono: string;
    foto: string;
  }>[];
  zonas: readonly Readonly<{
    sucursalId: string;
    nombre: string;
    izquierda: string;
    arriba: string;
    ancho: string;
    alto: string;
  }>[];
}>;

/** La vista previa: lo visible de las sucursales con carta en línea. Una zona con un porcentaje que no se puede dibujar no sale. */
export function armarLaVistaPrevia(filas: readonly FilaDeSucursal[]): VistaPreviaArmada {
  const enLinea = filas.filter((f) => f.enLinea);
  return {
    tarjetas: enLinea
      .filter((f) => f.tarjetaVisible)
      .map((f) => ({
        sucursalId: f.sucursalId,
        nombre: f.tarjetaNombre.trim() === "" ? f.nombre : f.tarjetaNombre.trim(),
        telefono: f.tarjetaTelefono.trim(),
        foto: f.tarjetaFoto.trim(),
      })),
    zonas: enLinea.flatMap((f) => {
      const izquierda = porcentajeParaDibujar(f.zonaX);
      const arriba = porcentajeParaDibujar(f.zonaY);
      const ancho = porcentajeParaDibujar(f.zonaAncho);
      const alto = porcentajeParaDibujar(f.zonaAlto);
      if (
        !f.zonaVisible ||
        izquierda === null ||
        arriba === null ||
        ancho === null ||
        alto === null
      )
        return [];
      return [{ sucursalId: f.sucursalId, nombre: f.nombre, izquierda, arriba, ancho, alto }];
    }),
  };
}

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
      sucursales: {
        etiqueta: texto(d, "usuarios.campo.sucursales"),
        filas: armarLasFilas(portal, d),
        conservadas: armarLasConservadas(portal),
        fueraDeLinea: texto(d, "catalogo.carta.fuera_de_linea"),
        nombre: texto(d, "catalogo.dato.nombre"),
        telefono: texto(d, "sucursal.telefono"),
        foto: texto(d, "catalogo.carta.direccion_de_la_imagen"),
        izquierda: texto(d, "portal.izquierda"),
        arriba: texto(d, "portal.arriba"),
        ancho: texto(d, "portal.ancho"),
        alto: texto(d, "portal.alto"),
        ocultar: texto(d, "catalogo.ocultar.ocultar"),
        oculto: texto(d, "catalogo.carta.oculto"),
        volverAMostrar: texto(d, "portal.mostrar"),
        vistaPrevia: texto(d, "portal.vista_previa"),
      },
      guardar: texto(d, "catalogo.accion.guardar"),
      puedeGuardar: puede(oferta.guardar),
    },
  };
}
