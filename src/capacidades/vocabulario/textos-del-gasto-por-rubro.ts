/**
 * Los textos nuevos del informe «Gasto por rubro y sucursal» (prefijo `compras.gasto_por_rubro.`; Compras GS-4, dueño 04/12/2026): el título (que también es el de la fila del menú, el de la hoja y el del archivo), las columnas «Compras» y «Caja»,
 * la fila «Sin rubro», la sección «Salidas con factura» y la nota «Las salidas de caja no discriminan IVA». Los seis están aprobados por el dueño el 04/12/2026 («sí a todos», brief `PR-GS-4` §6): DEC-COM-101. NINGÚN otro texto: «Rubro»,
 * «Sucursal», «Sin sucursal (administración central)», «Período», «Importe», «Total», «Desde», «Hasta», «Aplicar filtros» y «Exportar» reutilizan claves ya aprobadas; los errores salen con el genérico de compras.
 * Su propio archivo para que `catalogo-compras.ts` no pase el tope de líneas.
 */

const FUENTE = { decision: "DEC-COM-101" } as const;
const TEXTOS = "src/composicion/gasto-por-rubro-textos.ts";
const uso = (nombre: string) => ({ como: "FUNCION", archivo: TEXTOS, nombre }) as const;

export const TEXTOS_DEL_GASTO_POR_RUBRO = {
  "compras.gasto_por_rubro.titulo": {
    porDefecto: "Gasto por rubro y sucursal",
    usos: [
      uso("tituloDelGastoPorRubro"),
      { como: "FUNCION", archivo: "apps/web/ui/navegacion/menu.ts", nombre: "FILAS_DEL_MENU" },
    ],
    fuente: FUENTE,
  },
  "compras.gasto_por_rubro.columna_compras": {
    porDefecto: "Compras",
    usos: [uso("encabezadosDelGastoPorRubro")],
    fuente: FUENTE,
  },
  "compras.gasto_por_rubro.columna_caja": {
    porDefecto: "Caja",
    usos: [uso("encabezadosDelGastoPorRubro")],
    fuente: FUENTE,
  },
  "compras.gasto_por_rubro.sin_rubro": {
    porDefecto: "Sin rubro",
    usos: [uso("rotuloSinRubro")],
    fuente: FUENTE,
  },
  "compras.gasto_por_rubro.salidas_con_factura": {
    porDefecto: "Salidas con factura",
    usos: [uso("tituloDeLasSalidasConFactura")],
    fuente: FUENTE,
  },
  "compras.gasto_por_rubro.nota_sin_iva": {
    porDefecto: "Las salidas de caja no discriminan IVA",
    usos: [uso("notaDelIva")],
    fuente: FUENTE,
  },
} as const;
