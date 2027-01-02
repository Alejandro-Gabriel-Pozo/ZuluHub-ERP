import type { DefinicionDeDato } from "./tipos-de-datos";

/** Bien o servicio en el alta de producto (0426), en su archivo para no pasar el tope de líneas de `registro-de-productos.ts`. */
export const DATOS_DE_PRODUCTO_SERVICIO = {
  "tipo-de-producto": {
    // Lista cerrada: la regla está en el alta del catálogo y en la base.
    ficha: "src/modulos/catalogo/casos-de-uso/crear-producto.ts",
    propositos: [
      {
        para: "Si el producto vendible es un servicio (solo con turnos): sin stock ni combo, y no se cambia después.",
        fuente:
          "Pedernal-docs/11-especificaciones/fichas-de-modulo/a1-productos-y-precios.md §3 (`crearProducto`) y arquitectura/decisiones/registro/DEC-CAT-104.json",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/catalogo/FormularioDeAltaDeProducto.cliente.tsx"],
    ponerPor: ["productos.crear"],
    requiere: { modulo: "catalogo", estadoDeEmpresa: ["ACTIVE"] },
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
