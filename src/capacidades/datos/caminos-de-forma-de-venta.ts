import type { DefinicionDeCamino } from "./tipos-de-caminos";

/**
 * El camino de «Cómo se vende» de un producto, solo fracciones (ver `caminos.ts`), en su propio archivo para que `caminos-de-productos.ts` no pase el tope de líneas por archivo: solo cambia la ubicación.
 * Un camino no puede estar en dos fragmentos (lo comprueba `test/arquitectura/datos-por-modulo.test.ts`).
 */

const FORMA_DE_VENTA_DE_LA_FICHA =
  "apps/web/ui/plantillas/catalogo/FormaDeVentaDeLaFichaDeProducto.cliente.tsx";

export const CAMINOS_DE_FORMA_DE_VENTA = {
  // Productos, ficha: «Cómo se vende» (solo fracciones). El único dato son las porciones marcadas (ninguna es «por unidad»); la unidad, el paso (lo deriva el caso de uso de la porción más fina), el producto y
  // la versión no viajan en el formulario. Además de `productos.editar` el caso de uso exige `productos.cambiar_precio` (cambiar el paso reescribe filas de precio): lo decide el servidor, no la pantalla.
  "cambiar-como-se-vende-un-producto": {
    funcion:
      "Elegir en cuántas porciones se divide el entero de un producto que se vende por fracciones",
    pantallas: [FORMA_DE_VENTA_DE_LA_FICHA],
    pasos: [{ id: "porciones", campos: { porciones: "porciones-de-producto" } }],
    deriva: [],
    accion: {
      clave: "productos.editar",
      requiere: [],
      admite: ["porciones-de-producto"],
    },
    camposDeError: [],
  },
} as const satisfies Readonly<Record<string, DefinicionDeCamino>>;
