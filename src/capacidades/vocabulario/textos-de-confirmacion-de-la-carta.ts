import type { FuenteDeTexto, UsoDeTexto } from "./uso-y-fuente-de-texto";

/**
 * La confirmación de «Sacar de línea» y «Poner en línea» en «Carta en línea» (prefijo `catalogo.carta.`). Fuente: DEC-CAT-047, la maqueta «Carta en línea con secciones» v2 que el dueño aprobó el
 * 13/12/2026 («Aprobadas las dos maquetas»): los dos títulos y la frase del QR. «Cancelar» (`catalogo.accion.cancelar`), «Cerrar» (`vidriera.producto.cerrar`) y los dos verbos ya existían.
 * Aparte de `catalogo-catalogo.ts`, que está en el tope de líneas por archivo.
 */
const FUENTE: FuenteDeTexto = { decision: "DEC-CAT-047" };
const USOS: readonly [UsoDeTexto] = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/carta/modelo-de-carta-en-linea.ts",
    nombre: "armarLaCartaEnLinea",
  },
];

export const TEXTOS_DE_CONFIRMACION_DE_LA_CARTA = {
  "catalogo.carta.sacar_titulo": {
    porDefecto: "¿Sacar la carta de línea?",
    usos: USOS,
    fuente: FUENTE,
  },
  "catalogo.carta.sacar_aviso": {
    porDefecto: "Quien escanee el QR no la va a ver.",
    usos: USOS,
    fuente: FUENTE,
  },
  "catalogo.carta.poner_titulo": {
    porDefecto: "¿Poner la carta en línea?",
    usos: USOS,
    fuente: FUENTE,
  },
} as const;
