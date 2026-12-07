import type { DefinicionDeCamino } from "./tipos-de-caminos";

/**
 * Los caminos del módulo de recetas (ver `caminos.ts`), en su propio archivo para que dos ramas que suman caminos de módulos distintos no toquen las mismas líneas. Un camino no puede estar
 * en dos fragmentos (lo comprueba `test/arquitectura/datos-por-modulo.test.ts`).
 */

export const CAMINOS_DE_RECETAS = {
  // Recetas, crear o editar: el producto (solo al crear), el rinde, los pasos y las líneas (`receta_<línea>_ingrediente|bruto|merma`, campos repetidos: acá `bruto` y `merma`). El producto y el ingrediente ya no son campos: se eligen en la hoja de elegir (DEC-PRO-010), cuyas filas no son un componente de campo; el servidor los valida igual.
  // La versión que se vio y la unidad de cada ingrediente las fija la página (`bind`). Sin `campo` de error: todo rechazo de la receta sale como el genérico (`errores-de-recetas.ts`).
  "guardar-receta": {
    funcion: "Crear la receta de un producto o guardar una versión nueva de la que tiene",
    pantallas: ["apps/web/ui/plantillas/recetas/FormularioDeReceta.cliente.tsx"],
    pasos: [
      {
        id: "datos-de-la-receta",
        campos: {
          rinde: "rinde-de-receta",
          pasos: "pasos-de-receta",
        },
      },
      {
        id: "ingredientes-de-la-receta",
        campos: {
          bruto: "bruto-de-ingrediente-de-receta",
          merma: "merma-de-ingrediente-de-receta",
        },
      },
    ],
    deriva: [],
    accion: {
      clave: "composiciones.editar",
      requiere: ["rinde-de-receta", "bruto-de-ingrediente-de-receta"],
      admite: ["merma-de-ingrediente-de-receta", "pasos-de-receta"],
    },
    camposDeError: [],
  },
} as const satisfies Readonly<Record<string, DefinicionDeCamino>>;
