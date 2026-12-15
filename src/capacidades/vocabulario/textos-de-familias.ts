import type { FuenteDeTexto, UsoDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos de la lista de familias de productos de Catálogo (prefijo `catalogo.familia.`). Fuente: DEC-CAT-007. «Familias» es el rótulo que el dueño aprobó (maqueta `familias.html`, aprobada el
 * 12/11/2026, y rótulos del menú, 13/11/2026); la cantidad de productos sale de la tarjeta de la misma maqueta («n productos»), con su singular («1 producto»), que se suma por delegación (fila 173).
 * Los cinco de la ficha de una familia (DEC-CAT-009): «Agrupar en la carta», «Agrupar en el POS», «¿Quitar? Sale suelto en la carta y en el POS.», «Sí, quitar» y «No» son de la maqueta
 * `familias.html` (tabla «Textos por aprobar» y «Textos que se reutilizan», aprobada el 12/11/2026).
 * Los dos de «Nueva familia» y «Renombrar» (DEC-CAT-010): «Nueva familia» y «Ya existe una familia con ese nombre» no figuran en la maqueta `familias.html` (no dibuja el alta ni el renombrado); se suman por delegación
 * (fila 173), por analogía exacta con «Nueva sección» y «Ya existe una sección con ese nombre» (`productos-secciones.html:329` y `:333`, aprobados el 12/11/2026). Revertir: quitar las dos claves.
 * Lo que la pantalla ya podía decir con un texto existente NO tiene clave nueva (una regla, un lugar): «Desactivar» y «Reactivar» (`catalogo.accion.*`) y «Desactivado» (`catalogo.estado.desactivado`).
 */
const FUENTE: FuenteDeTexto = { decision: "DEC-CAT-007" };
const FUENTE_DE_LA_FICHA: FuenteDeTexto = { decision: "DEC-CAT-009" };
const FUENTE_DEL_NOMBRE: FuenteDeTexto = { decision: "DEC-CAT-010" };
const FUENTE_DEL_NOMBRE_EN_LA_FAMILIA: FuenteDeTexto = { decision: "DEC-CAT-030" };
const FUENTE_DEL_SELECTOR: FuenteDeTexto = { decision: "DEC-CAT-034" };
const FUENTE_DEL_ORDEN_POR_PRECIO: FuenteDeTexto = { decision: "DEC-CAT-039" };
const MODELO = "apps/web/ui/plantillas/catalogo/modelo-de-familias.ts";
const MODELO_DE_LA_FICHA = "apps/web/ui/plantillas/catalogo/modelo-de-familia.ts";
const usoDe = (nombre: string): readonly [UsoDeTexto] => [
  {
    como: "FUNCION",
    archivo: nombre === "armarLaFichaDeFamilia" ? MODELO_DE_LA_FICHA : MODELO,
    nombre,
  },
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
  "catalogo.familia.agrupar_en_carta": {
    porDefecto: "Agrupar en la carta",
    usos: usoDe("armarLaFichaDeFamilia"),
    fuente: FUENTE_DE_LA_FICHA,
  },
  "catalogo.familia.agrupar_en_pos": {
    porDefecto: "Agrupar en el POS",
    usos: usoDe("armarLaFichaDeFamilia"),
    fuente: FUENTE_DE_LA_FICHA,
  },
  "catalogo.familia.pregunta_quitar": {
    porDefecto: "¿Quitar? Sale suelto en la carta y en el POS.",
    usos: usoDe("armarLaFichaDeFamilia"),
    fuente: FUENTE_DE_LA_FICHA,
  },
  "catalogo.familia.si_quitar": {
    porDefecto: "Sí, quitar",
    usos: usoDe("armarLaFichaDeFamilia"),
    fuente: FUENTE_DE_LA_FICHA,
  },
  "catalogo.familia.no_quitar": {
    porDefecto: "No",
    usos: usoDe("armarLaFichaDeFamilia"),
    fuente: FUENTE_DE_LA_FICHA,
  },
  "catalogo.familia.nueva": {
    porDefecto: "Nueva familia",
    usos: usoDe("armarElEnlaceDeNuevaFamilia"),
    fuente: FUENTE_DEL_NOMBRE,
  },
  "catalogo.familia.nombre_en_la_familia": {
    porDefecto: "Nombre dentro de la familia",
    usos: usoDe("armarLaFichaDeFamilia"),
    fuente: FUENTE_DEL_NOMBRE_EN_LA_FAMILIA,
  },
  "catalogo.familia.ayuda_nombre_en_la_familia": {
    porDefecto:
      "Es lo que se ve dentro de la familia, en la carta y en el POS. Si lo dejás vacío, se ve el nombre completo.",
    largoMaximo: 120,
    usos: usoDe("armarLaFichaDeFamilia"),
    fuente: FUENTE_DEL_NOMBRE_EN_LA_FAMILIA,
  },
  "catalogo.familia.nombre_en_la_familia_repetido": {
    porDefecto: "Ya hay un producto con ese nombre en esta familia",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-catalogo.ts",
        nombre: "traducirErrorDeCatalogo",
      },
    ],
    fuente: FUENTE_DEL_NOMBRE_EN_LA_FAMILIA,
  },
  "catalogo.familia.nombre_completo": {
    porDefecto: "Nombre completo: {nombre}",
    marcadores: ["nombre"],
    usos: usoDe("armarLaFichaDeFamilia"),
    fuente: FUENTE_DEL_NOMBRE_EN_LA_FAMILIA,
  },
  "catalogo.familia.forma_en_la_carta": {
    porDefecto: "Cómo se muestra en la carta",
    usos: usoDe("armarLaFichaDeFamilia"),
    fuente: FUENTE_DEL_SELECTOR,
  },
  "catalogo.familia.forma_descripcion": {
    porDefecto: "Descripción",
    usos: usoDe("armarLaFichaDeFamilia"),
    fuente: FUENTE_DEL_SELECTOR,
  },
  "catalogo.familia.forma_tabla": {
    porDefecto: "Tabla",
    usos: usoDe("armarLaFichaDeFamilia"),
    fuente: FUENTE_DEL_SELECTOR,
  },
  "catalogo.familia.forma_en_fila": {
    porDefecto: "En fila",
    usos: usoDe("armarLaFichaDeFamilia"),
    fuente: FUENTE_DEL_SELECTOR,
  },
  "catalogo.familia.mayor_precio_primero": {
    porDefecto: "Mayor precio primero",
    usos: usoDe("armarLaFichaDeFamilia"),
    fuente: FUENTE_DEL_ORDEN_POR_PRECIO,
  },
  "catalogo.error.familia_repetida": {
    porDefecto: "Ya existe una familia con ese nombre",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-catalogo.ts",
        nombre: "traducirErrorDeCatalogo",
      },
    ],
    fuente: FUENTE_DEL_NOMBRE,
  },
} as const;
