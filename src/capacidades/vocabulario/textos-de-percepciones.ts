/**
 * Los textos de las percepciones por tipo (prefijo `compras.factura.`; Compras, PERCEP-1, dueño 05/12/2026, DEC-COM-090): el rótulo de cada uno de los seis campos de importe y el de la descripción de «otro tributo». Los siete los
 * aprobó el dueño; el título «Percepciones» ya existía (`compras.factura.percepciones`). NINGÚN otro texto: no hay «Sin clasificar» ni rótulos en plural, y el campo que falta (la descripción) se marca sin mensaje. Su propio archivo
 * para que `catalogo-compras.ts` no pase el tope de líneas; viajan con los de los rubros (`textos-de-rubros-de-gasto.ts`). «Nuevo gasto» y «Cargar factura» usan los mismos (los resuelve `textosDeNuevaCompra`).
 */

const FUENTE = { decision: "DEC-COM-090" } as const;
const USOS = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/compras/nueva/textos-de-nueva-compra.ts",
    nombre: "textosDeNuevaCompra",
  },
] as const;
/** Los que además son encabezado de columna del Libro IVA Compras (DEC-COM-221). */
const USOS_Y_LIBRO_IVA = [
  ...USOS,
  {
    como: "FUNCION",
    archivo: "src/composicion/libro-iva-textos.ts",
    nombre: "encabezadoDelTributo",
  },
] as const;

export const TEXTOS_DE_PERCEPCIONES = {
  "compras.factura.percepcion_iva": {
    porDefecto: "Percepción de IVA",
    usos: USOS_Y_LIBRO_IVA,
    fuente: FUENTE,
  },
  "compras.factura.percepcion_otros_nacionales": {
    porDefecto: "Percepción de otros impuestos nacionales",
    usos: USOS_Y_LIBRO_IVA,
    fuente: FUENTE,
  },
  "compras.factura.percepcion_ingresos_brutos": {
    porDefecto: "Percepción de Ingresos Brutos",
    usos: USOS_Y_LIBRO_IVA,
    fuente: FUENTE,
  },
  "compras.factura.percepcion_municipal": {
    porDefecto: "Percepción municipal",
    usos: USOS_Y_LIBRO_IVA,
    fuente: FUENTE,
  },
  "compras.factura.impuesto_interno": {
    porDefecto: "Impuesto interno",
    usos: USOS_Y_LIBRO_IVA,
    fuente: FUENTE,
  },
  "compras.factura.otro_tributo": {
    porDefecto: "Otro tributo",
    usos: USOS_Y_LIBRO_IVA,
    fuente: FUENTE,
  },
  "compras.factura.otro_tributo_descripcion": {
    porDefecto: "Descripción del tributo",
    usos: USOS,
    fuente: FUENTE,
  },
} as const;
