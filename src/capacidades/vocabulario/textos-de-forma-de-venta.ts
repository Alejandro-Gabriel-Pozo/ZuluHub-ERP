/**
 * Los textos de «Cómo se vende» de la ficha de un producto, solo fracciones (prefijo `catalogo.forma.`), en su propio archivo para que `catalogo-catalogo.ts` no pase el tope de líneas por archivo. «Cómo se vende»,
 * «Porciones» y «Paso mínimo» los aprobó el dueño el 14/11/2026 (`decisiones-del-dueno-2026-11.md`, fila 117, punto 1; «Porciones» ya estaba confirmado el 12/11/2026, línea 81, punto c; DEC-0370). Los
 * rótulos ½ ¼ ⅛ son los de la venta (`ventas.cantidad.fraccion_*`, fila 117 punto 2): no se repiten acá. «Fracciones», «Peso» y «Unidad de venta» quedan sin cargar: esta pantalla no ofrece peso.
 */
export const TEXTOS_DE_FORMA_DE_VENTA = {
  "catalogo.forma.titulo": { porDefecto: "Cómo se vende" },
  "catalogo.forma.porciones": { porDefecto: "Porciones" },
  "catalogo.forma.paso": { porDefecto: "Paso mínimo" },
  // En la ficha del producto, bajo la unidad: qué hacer si se cargó mal (la unidad no se cambia, DEC-STK-033).
  "catalogo.ficha.unidad_mal_titulo": {
    porDefecto: "¿La unidad está mal?",
    fuente: { decision: "DEC-STK-033" },
  },
  "catalogo.ficha.unidad_mal_pasos": {
    porDefecto:
      "No se cambia. Dejá su existencia en cero, sacalo de las recetas, cambiale el nombre, vaciale los códigos, desactivalo y creá otro. Lo hace quien administra el catálogo y el stock.",
    largoMaximo: 200,
    fuente: { decision: "DEC-STK-033" },
  },
} as const;
