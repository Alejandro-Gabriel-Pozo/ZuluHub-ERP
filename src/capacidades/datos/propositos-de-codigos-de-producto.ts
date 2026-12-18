import type { Proposito } from "./tipos-de-datos";

/**
 * Lo que el registro de datos de productos sabe de la pantalla «Códigos de producto» (17/12/2026), en su propio archivo para que `registro-de-productos.ts` no pase el tope de líneas por archivo:
 * quién la consume y para qué sirve el dato «código interno» ahí. Solo cambia la ubicación: el dato es el mismo (`codigo-interno-de-producto`).
 */
const PROPOSITO: Proposito = {
  para: "Código interno de un producto que todavía no lo tiene, completado en la pantalla «Códigos de producto»: una fila por producto y un solo «Guardar»; nunca pisa uno ya cargado.",
  fuente:
    "Pedernal-docs/11-especificaciones/fichas-de-modulo/a1-productos-y-precios.md §5 (datos del producto y sus primitivas: el código interno) y, para esta pantalla, las decisiones del dueño del 17/12/2026 (E2, respondida sí) y arquitectura/decisiones/registro/DEC-PRO-115.json del repositorio de código",
};

/** El consumidor (la pantalla) y el propósito del dato `codigo-interno-de-producto` en ella. */
export const CODIGOS_MASIVOS = {
  consumidor: "apps/web/ui/plantillas/catalogo/CodigosDeProductos.cliente.tsx",
  proposito: PROPOSITO,
} as const;
