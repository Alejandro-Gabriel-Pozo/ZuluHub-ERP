/**
 * Los textos de «Códigos de producto» (prefijo `catalogo.codigos.`), en su propio archivo para que `catalogo-catalogo.ts` no pase el tope de líneas por archivo. «Códigos de producto» (título de la pantalla
 * y rótulo del enlace en Productos) y «Ya tenía código» (una fila a la que otra persona le cargó otro código antes): según E2 de las decisiones del dueño del 17/12/2026, respondida sí (DEC-PRO-115); los
 * dos textos los aceptó el orquestador por delegación (fila 173). El resto de la pantalla reutiliza textos ya aprobados («Código interno», «Guardar», «Sin resultados», «Ya existe un producto con ese código»).
 */
export const TEXTOS_DE_CODIGOS_DE_PRODUCTO = {
  "catalogo.codigos.titulo": { porDefecto: "Códigos de producto" },
  "catalogo.codigos.ya_tenia": { porDefecto: "Ya tenía código" },
} as const;
