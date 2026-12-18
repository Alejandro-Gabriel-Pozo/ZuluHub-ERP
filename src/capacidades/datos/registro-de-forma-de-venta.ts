import type { DefinicionDeDato } from "./tipos-de-datos";

/**
 * Los datos de «Cómo se vende» de un producto, solo fracciones (ver `registro.ts`), en su propio archivo para que `registro-de-productos.ts` no pase el tope de líneas por archivo: solo cambia la
 * ubicación, ningún otro dato ni consumidor.
 */

const FORMA_DE_VENTA_DE_LA_FICHA =
  "apps/web/ui/plantillas/catalogo/FormaDeVentaDeLaFichaDeProducto.cliente.tsx";

export const DATOS_DE_FORMA_DE_VENTA = {
  "porciones-de-producto": {
    // La primitiva ya existe y es la que valida el servidor (`porciones.ts`: las porciones permitidas y el paso derivado viven ahí, una sola vez); la pantalla no escribe ningún número.
    ficha: "src/modulos/catalogo/dominio/porciones.ts",
    propositos: [
      {
        para: "En cuántas partes se divide el entero de un producto que se vende por fracciones (2, 4 u 8: ½, ¼, ⅛), una o varias a la vez; ninguna es «por unidad». El paso mínimo se deriva de la más fina.",
        fuente:
          "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-11.md línea 52 (12/11/2026: «Productos también. Solo 2, 4 y 8»), líneas 117 y 122 (14/11/2026: textos de «Cómo se vende» y paso derivado) y la maqueta aprobada (`productos.html`, «Cómo se vende», carpeta de prototipos de Pedernal-docs 10-ux-ui)",
      },
    ],
    consumidores: [FORMA_DE_VENTA_DE_LA_FICHA],
    ponerPor: ["productos.editar", "productos.cambiar_precio"],
    requiere: { modulo: "catalogo", estadoDeEmpresa: ["ACTIVE"] },
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
