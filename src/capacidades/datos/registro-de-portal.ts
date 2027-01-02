import type { DefinicionDeDato } from "./tipos-de-datos";

/**
 * Los datos del portal de la vidriera del registro de datos (ver `registro.ts`), en su propio archivo. Los largos NO se repiten acá: viven una vez en la primitiva (`datos-de-portal.ts`); la base los copia
 * en los CHECK de `portal_de_empresa` y una prueba falla si difieren.
 */
const FORMULARIO = "apps/web/ui/plantillas/portal/FormularioDePortal.cliente.tsx";
const EDITOR = "apps/web/ui/plantillas/portal/EditorDeSucursalesDelPortal.cliente.tsx";
const PONER_POR = ["vidrieras.administrar_portal"] as const;
const REQUIERE = { modulo: "vidriera", estadoDeEmpresa: ["ACTIVE"] } as const;
const FUENTE =
  "Pedernal-docs 10-ux-ui, maqueta portal-de-la-empresa.html (Aspecto, Colores, Portal) y portal-de-la-empresa-imagen-y-zonas.md; filas 232 y 235 de decisiones-del-dueno-2026-11.md (colores libres con contraste 7:1; imagen por dirección externa)";

const COLOR = (donde: string): DefinicionDeDato => ({
  ficha: "src/capacidades/experiencia/tema-css.ts",
  propositos: [
    {
      para: `Color de ${donde} del portal: una de las seis paletas u otro color con la forma #rrggbb; sin elegir usa lo de la empresa. El color del texto se deriva con contraste 7:1.`,
      fuente: FUENTE,
    },
  ],
  consumidores: [FORMULARIO],
  ponerPor: PONER_POR,
  requiere: REQUIERE,
});

const EDITOR_DEL_SITIO = "apps/web/ui/plantillas/sitio/FormularioDeSitio.cliente.tsx";
const FUENTE_DEL_SITIO = "arquitectura/operaciones/sitio-de-la-empresa.md (DEC-DOM-004)";
const DATO_DEL_SITIO = (para: string): DefinicionDeDato => ({
  ficha: "src/primitivas/texto/datos-de-sitio.ts",
  propositos: [{ para, fuente: FUENTE_DEL_SITIO }],
  consumidores: [EDITOR_DEL_SITIO],
  ponerPor: PONER_POR,
  requiere: REQUIERE,
});

export const DATOS_DE_PORTAL = {
  "titulo-del-sitio": DATO_DEL_SITIO(
    "Título del sitio de la empresa: una línea, obligatorio, con el largo que fija su primitiva; es el encabezado de la página.",
  ),
  "titulo-de-las-sucursales-del-sitio": DATO_DEL_SITIO(
    "Título de la grilla de sucursales del sitio: una línea y opcional, con el largo que fija su primitiva.",
  ),
  "texto-del-sitio": DATO_DEL_SITIO(
    "Texto del sitio de la empresa: párrafos de texto simple, opcional, con el largo que fija su primitiva.",
  ),
  "variante-del-portal": {
    ficha: "src/modulos/portal/dominio/portal.ts",
    propositos: [
      {
        para: "Aspecto del portal: A (listado de tarjetas) o B (imagen con tarjetas); cambiar de una a otra no pierde lo cargado en la otra.",
        fuente: FUENTE,
      },
    ],
    consumidores: [FORMULARIO],
    ponerPor: PONER_POR,
    requiere: REQUIERE,
  },
  "linea-superior-del-portal": {
    ficha: "src/primitivas/texto/datos-de-portal.ts",
    propositos: [
      {
        para: `Línea sobre el título del portal: texto libre y opcional, de una línea y con el largo que fija su primitiva; vacío se ve la de siempre.`,
        fuente: FUENTE,
      },
    ],
    consumidores: [FORMULARIO],
    ponerPor: PONER_POR,
    requiere: REQUIERE,
  },
  "titulo-del-portal": {
    ficha: "src/primitivas/texto/datos-de-portal.ts",
    propositos: [
      {
        para: `Título del portal: texto libre y opcional, de una línea y con el largo que fija su primitiva; vacío se ve el de siempre.`,
        fuente: FUENTE,
      },
    ],
    consumidores: [FORMULARIO],
    ponerPor: PONER_POR,
    requiere: REQUIERE,
  },
  "color-del-encabezado-del-portal": COLOR("fondo del encabezado, detrás del logo,"),
  "color-de-la-pagina-del-portal": COLOR("fondo de toda la página"),
  "color-detras-de-la-imagen-del-portal": COLOR(
    "la tarjeta redondeada detrás de la imagen o del listado",
  ),
  "logo-del-portal": {
    ficha: "src/capacidades/activos/direccion-externa.ts",
    propositos: [
      {
        para: "Logo de la empresa en el encabezado del portal público, por dirección de la imagen en un proveedor permitido (no se suben archivos): jpg, png o webp; vacío no muestra logo.",
        fuente: FUENTE,
      },
    ],
    consumidores: [FORMULARIO],
    ponerPor: PONER_POR,
    requiere: REQUIERE,
  },
  "imagen-del-portal": {
    ficha: "src/capacidades/activos/direccion-externa.ts",
    propositos: [
      {
        para: "Imagen de la variante B del portal, por dirección de la imagen en un proveedor permitido (no se suben archivos): jpg, png o webp, de hasta 3 MB comprobado por el servidor al pedirla.",
        fuente: FUENTE,
      },
    ],
    consumidores: [FORMULARIO],
    ponerPor: PONER_POR,
    requiere: REQUIERE,
  },
  "nombre-de-la-tarjeta-del-portal": {
    ficha: "src/primitivas/texto/datos-de-carta-publica.ts",
    propositos: [
      {
        para: "Nombre que muestra la tarjeta de una sucursal en el portal (variante A): el mismo dato que el nombre de la carta; vacío muestra el nombre de la sucursal.",
        fuente: FUENTE,
      },
    ],
    consumidores: [EDITOR],
    ponerPor: PONER_POR,
    requiere: REQUIERE,
  },
  "telefono-de-la-tarjeta-del-portal": {
    ficha: "src/primitivas/texto/datos-de-portal.ts",
    propositos: [
      {
        para: "Teléfono de la tarjeta de una sucursal en el portal: solo números y con el largo que fija su primitiva; vacío no muestra teléfono.",
        fuente: FUENTE,
      },
    ],
    consumidores: [EDITOR],
    ponerPor: PONER_POR,
    requiere: REQUIERE,
  },
  "foto-de-la-tarjeta-del-portal": {
    ficha: "src/capacidades/activos/direccion-externa.ts",
    propositos: [
      {
        para: "Foto de la tarjeta de una sucursal en el portal, por dirección de la imagen en un proveedor permitido (no se suben archivos); vacío no muestra foto.",
        fuente: FUENTE,
      },
    ],
    consumidores: [EDITOR],
    ponerPor: PONER_POR,
    requiere: REQUIERE,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
