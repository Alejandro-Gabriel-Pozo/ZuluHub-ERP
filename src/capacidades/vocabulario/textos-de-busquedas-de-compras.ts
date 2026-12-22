/** Los textos de los buscadores de Compras (prefijo `compras.busqueda.`), en su propio archivo para que `catalogo-compras.ts` no pase el tope de líneas. */
export const TEXTOS_DE_BUSQUEDAS_DE_COMPRAS = {
  // Los buscadores de producto y de proveedor, cuando hay más de los que se listan (dueño, hoja 4 del 22/12: «3. A» y «4. A»).
  "compras.busqueda.escribi_para_ver_mas": {
    porDefecto: "Escribí para ver más",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/nueva/textos-de-nueva-compra.ts",
        nombre: "textosDeNuevaCompra",
      },
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/ordenes/textos-de-ordenes.ts",
        nombre: "textosDeOrdenes",
      },
    ],
    fuente: { decision: "DEC-COM-217" },
  },
} as const;
