/**
 * Los textos nuevos de la pantalla «Portal» de la empresa (maqueta `portal-de-la-empresa.html`, claves `portal.*`; las letras A y B, de `carta-libro.html`). En su archivo para que `catalogo.ts`
 * no pase el tope de líneas; `TEXTOS_DE_CARTA_PUBLICA` los suma con un spread. Lo que ya existe se reusa y NO se repite acá: «Colores», «Usar lo de la empresa», las seis paletas, «Otro color», «Logo»,
 * «Quitar», «Dirección de la imagen», «La dirección no sirve», «Guardar». Fuente: el inventario aceptado por delegación del orquestador (fila 173), `DEC-CAT-008`.
 */
const FUENTE = { decision: "DEC-CAT-008" } as const;

export const TEXTOS_DEL_PORTAL = {
  "portal.titulo": { porDefecto: "Portal", usos: ["DE_FICHA"], fuente: FUENTE },
  "portal.aspecto": { porDefecto: "Aspecto", usos: ["DE_FICHA"], fuente: FUENTE },
  "portal.modelo_a": {
    porDefecto: "A · Listado de tarjetas",
    usos: [{ como: "DATO", dato: "variante-del-portal" }],
    fuente: FUENTE,
  },
  "portal.modelo_b": {
    porDefecto: "B · Imagen con tarjetas",
    usos: [{ como: "DATO", dato: "variante-del-portal" }],
    fuente: FUENTE,
  },
  "portal.linea": {
    porDefecto: "Línea sobre el título",
    usos: [{ como: "DATO", dato: "linea-superior-del-portal" }],
    fuente: FUENTE,
  },
  "portal.tit": {
    porDefecto: "Título",
    usos: [{ como: "DATO", dato: "titulo-del-portal" }],
    fuente: FUENTE,
  },
  "portal.enc": {
    porDefecto: "Encabezado",
    usos: [{ como: "DATO", dato: "color-del-encabezado-del-portal" }],
    fuente: FUENTE,
  },
  "portal.pag": {
    porDefecto: "Página",
    usos: [{ como: "DATO", dato: "color-de-la-pagina-del-portal" }],
    fuente: FUENTE,
  },
  "portal.detras": {
    porDefecto: "Detrás de la imagen",
    usos: [{ como: "DATO", dato: "color-detras-de-la-imagen-del-portal" }],
    fuente: FUENTE,
  },
  "portal.mostrar": { porDefecto: "Volver a mostrar", usos: ["DE_FICHA"], fuente: FUENTE },
} as const;
