/**
 * Los textos de la sección «Adjuntos» del detalle de una factura (prefijo `compras.adjuntos.`). Los aceptó el orquestador sobre el inventario de la sesión (delegación fila 173, 24/12/2026; DEC-COM-245); «Anulado» y «Archivo» son SUPUESTO
 * (DEC-COM-245) hasta que se confirmen. Su propio archivo para que `catalogo-compras.ts` no pase el tope de líneas.
 */
const usos = [
  {
    como: "FUNCION" as const,
    archivo: "apps/web/ui/plantillas/compras/adjuntos/textos-de-adjuntos.ts",
    nombre: "textosDeAdjuntos",
  },
] as const;
const texto = (porDefecto: string, largoMaximo?: number) => ({
  porDefecto,
  usos,
  fuente: { decision: "DEC-COM-245" } as const,
  ...(largoMaximo === undefined ? {} : { largoMaximo }),
});

export const TEXTOS_DE_ADJUNTOS_DE_FACTURA = {
  "compras.adjuntos.titulo": texto("Adjuntos"),
  "compras.adjuntos.vacio": texto("Sin adjuntos"),
  "compras.adjuntos.archivo": texto("Archivo"),
  "compras.adjuntos.subir": texto("Subir archivo"),
  "compras.adjuntos.subiendo": texto("Subiendo…"),
  "compras.adjuntos.descargar": texto("Descargar"),
  "compras.adjuntos.anular": texto("Anular"),
  "compras.adjuntos.anulado": texto("Anulado"),
  "compras.adjuntos.motivo": texto("Motivo"),
  "compras.adjuntos.error_tipo": texto("Solo se pueden subir archivos PDF, JPG o PNG.", 120),
  "compras.adjuntos.error_tamano": texto(
    "El archivo está vacío o pesa más de 10 MB. Elegí otro.",
    120,
  ),
  "compras.adjuntos.error_tope": texto(
    "Esta factura ya tiene 10 adjuntos. Anulá uno para subir otro.",
    120,
  ),
  "compras.adjuntos.error_subida": texto("No se pudo subir el archivo. Probá de nuevo.", 120),
  "compras.adjuntos.error_almacen": texto(
    "Los adjuntos no están disponibles. Avisá al administrador.",
    120,
  ),
} as const;
