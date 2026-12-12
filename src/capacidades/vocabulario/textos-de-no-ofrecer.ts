/**
 * Los textos de «No ofrecer hoy» de la pantalla de una sección de la carta (0174; dueño, 12/12/2026: «hoy no ofrecemos esto»; maqueta aprobada `maqueta-ocultar-orden` v6). Palabras del dueño, aceptadas por
 * delegación (fila 173): `DEC-CAT-042`. En su archivo para que `catalogo-catalogo.ts` (al tope) no pase el tope de líneas; `TEXTOS_DE_CARTA_PUBLICA` los suma con un spread. Lo que ya existe se reusa y NO se repite acá:
 * «Quitar {nombre}», «Agregar producto», «Esta acción no está permitida», «Oculto» (ese es de «Ocultar», otra cosa).
 */
const FUENTE = { decision: "DEC-CAT-042" } as const;
const USO = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/catalogo/modelo-de-secciones.ts",
    nombre: "armarLaOfertaDeLaFila",
  },
] as const;

export const TEXTOS_DE_NO_OFRECER = {
  "catalogo.carta.no_ofrecer": { porDefecto: "No ofrecer hoy", usos: USO, fuente: FUENTE },
  "catalogo.carta.volver_a_ofrecer": { porDefecto: "Volver a ofrecer", usos: USO, fuente: FUENTE },
  "catalogo.carta.no_se_ofrece": { porDefecto: "No se ofrece hoy", usos: USO, fuente: FUENTE },
} as const;
