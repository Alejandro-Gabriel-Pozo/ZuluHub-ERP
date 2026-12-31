import type { FuenteDeTexto, UsoDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los dos avisos nuevos de la descarga del stock a Excel: demasiadas filas para un archivo y período de más de 12 meses (dicen qué hacer: DEC-PAN-138). Las hojas, los encabezados
 * y los valores de celda reutilizan textos ya aprobados (`src/composicion/stock-exportacion-textos.ts`).
 */
const FUENTE: FuenteDeTexto = { decision: "DEC-STK-048" };
const DE_LA_EXPORTACION: UsoDeTexto = {
  como: "FUNCION",
  archivo: "src/capacidades/experiencia/respuesta-de-stock.ts",
  nombre: "CLAVES_DE_ERRORES_DE_STOCK",
};

export const TEXTOS_DE_EXPORTACION_DE_STOCK = {
  "stock.error.exportacion_demasiado_grande": {
    porDefecto: "Hay demasiadas filas para un solo archivo: elegí un período más corto.",
    usos: [DE_LA_EXPORTACION],
    fuente: FUENTE,
  },
  "stock.error.exportacion_periodo_largo": {
    porDefecto: "El período puede tener hasta 12 meses.",
    usos: [DE_LA_EXPORTACION],
    fuente: FUENTE,
  },
} as const;
