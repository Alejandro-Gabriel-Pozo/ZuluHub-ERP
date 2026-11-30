import type { FuenteDeTexto, UsoDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos de la lista de familias de productos de Catálogo (prefijo `catalogo.familia.`). Fuente: DEC-CAT-005. «Familias» es el rótulo que el dueño aprobó (maqueta `familias.html`, aprobada el
 * 12/11/2026, y rótulos del menú, 13/11/2026); la cantidad de productos sale de la tarjeta de la misma maqueta («n productos»), con su singular («1 producto»), que se suma por delegación (fila 173).
 * Lo que la pantalla ya podía decir con un texto existente NO tiene clave nueva (una regla, un lugar): «Desactivar» y «Reactivar» (`catalogo.accion.*`) y «Desactivado» (`catalogo.estado.desactivado`).
 */
const FUENTE: FuenteDeTexto = { decision: "DEC-CAT-005" };
const MODELO = "apps/web/ui/plantillas/catalogo/modelo-de-familias.ts";
const usoDe = (nombre: string): readonly [UsoDeTexto] => [
  { como: "FUNCION", archivo: MODELO, nombre },
];

export const TEXTOS_DE_FAMILIAS = {
  "catalogo.familia.titulo": {
    porDefecto: "Familias",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/app/s/app/(operacion)/catalogo/familias/page.tsx",
        nombre: "PaginaDeFamilias",
      },
      { como: "FUNCION", archivo: "apps/web/ui/navegacion/menu.ts", nombre: "FILAS_DEL_MENU" },
    ],
    fuente: FUENTE,
  },
  "catalogo.familia.productos": {
    porDefecto: "{n} productos",
    marcadores: ["n"],
    usos: usoDe("armarLaListaDeFamilias"),
    fuente: FUENTE,
  },
  "catalogo.familia.un_producto": {
    porDefecto: "1 producto",
    usos: usoDe("armarLaListaDeFamilias"),
    fuente: FUENTE,
  },
} as const;
