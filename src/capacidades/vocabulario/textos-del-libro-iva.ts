/**
 * Los textos nuevos del Libro IVA Compras (prefijo `compras.libro_iva.`; Compras PR-LIVA-1, dueño 04/12/2026): el título (que también es el de la fila del menú, el de la hoja y el del archivo) y «Crédito fiscal computable».
 * Los dos están aprobados por el dueño el 04/12/2026 (según el encargo `PR-LIVA-1`, §6, relayado por el orquestador): DEC-COM-071. Aparte, el aviso de «Otro tributo» en singular y plural (dueño 23/12/2026, DEC-COM-233). NINGÚN otro texto: «Desde» y «Hasta» (`fiscal.pantalla.listado_rotulo_desde` y `_hasta`), «Período», «IVA», «Total»,
 * «Proveedor», «Tipo», «CUIT», «Punto de venta», «Número», «Neto gravado», «No gravado», «Exento», «Anulación», «Motivo» y los encabezados por alícuota («Neto gravado {alicuota} %», «IVA {alicuota} %») reutilizan claves ya aprobadas; los errores
 * salen con el genérico de compras. Las columnas de percepciones por tipo, «Sin clasificar», «Otros tributos», la naturaleza y la fecha de la anulación esperan su aprobación y NO están en este archivo. Su propio archivo para que `catalogo-compras.ts` no pase el tope de líneas.
 */

const FUENTE = { decision: "DEC-COM-071" } as const;
const textos = [
  { como: "FUNCION", archivo: "src/composicion/libro-iva-textos.ts", nombre: "tituloDelLibroIva" },
] as const;

const FUENTE_DEL_AVISO = { decision: "DEC-COM-233" } as const;
const usoDelAviso = [
  { como: "FUNCION", archivo: "src/composicion/libro-iva-textos.ts", nombre: "avisoDeOtroTributo" },
] as const;

export const TEXTOS_DEL_LIBRO_IVA = {
  "compras.libro_iva.titulo": {
    porDefecto: "Libro IVA Compras",
    usos: [
      ...textos,
      { como: "FUNCION", archivo: "apps/web/ui/navegacion/menu.ts", nombre: "FILAS_DEL_MENU" },
    ],
    fuente: FUENTE,
  },
  "compras.libro_iva.credito_fiscal_computable": {
    porDefecto: "Crédito fiscal computable",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/libro-iva-textos.ts",
        nombre: "encabezadosDelLibroIva",
      },
    ],
    fuente: FUENTE,
  },
  // La marca de la fila que trae el crédito confirmado después (DEC-COM-292, pendiente del visto del dueño).
  "compras.libro_iva.marca_de_alta_posterior": {
    porDefecto: "Crédito confirmado",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/libro-iva-textos.ts",
        nombre: "marcaDeConfirmacion",
      },
    ],
    fuente: { decision: "DEC-COM-292" },
  },
  // Texto fiscal aprobado por el dueño el 23/12/2026 («Con ese texto.», DEC-COM-233).
  "compras.libro_iva.aviso_otro_tributo_uno": {
    porDefecto: "Hay 1 importe en «Otro tributo». Revisalo antes de cerrar el mes.",
    usos: usoDelAviso,
    fuente: FUENTE_DEL_AVISO,
  },
  "compras.libro_iva.aviso_otro_tributo": {
    porDefecto: "Hay {cantidad} importes en «Otro tributo». Revisalos antes de cerrar el mes.",
    marcadores: ["cantidad"],
    usos: usoDelAviso,
    fuente: FUENTE_DEL_AVISO,
  },
} as const;
