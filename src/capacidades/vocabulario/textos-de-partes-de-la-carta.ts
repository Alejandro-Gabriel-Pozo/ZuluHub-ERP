import type { FuenteDeTexto, UsoDeTexto } from "./uso-y-fuente-de-texto";

/**
 * «Carta en línea» por partes (prefijo `catalogo.carta.`): el primer chip, «Portada», y el enlace «Ver» que abre la carta pública en otra pestaña. Fuente: DEC-CAT-048, la maqueta «Carta en línea con
 * secciones» v2 que el dueño aprobó el 13/12/2026 («Aprobadas las dos maquetas»): son los dos únicos textos nuevos; el resto («Nueva sección», «Sin sección», «Ocultar», «Oculto»…) ya existía.
 * Aparte de `catalogo-catalogo.ts`, que está en el tope de líneas por archivo.
 */
const FUENTE: FuenteDeTexto = { decision: "DEC-CAT-048" };
const USOS: readonly [UsoDeTexto] = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/carta/modelo-de-carta-en-linea.ts",
    nombre: "armarLaCartaEnLinea",
  },
];

export const TEXTOS_DE_PARTES_DE_LA_CARTA = {
  "catalogo.carta.ver": { porDefecto: "Ver", usos: USOS, fuente: FUENTE },
  "catalogo.carta.parte_portada": { porDefecto: "Portada", usos: USOS, fuente: FUENTE },
} as const;
