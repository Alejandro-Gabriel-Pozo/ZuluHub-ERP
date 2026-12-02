import type { FuenteDeTexto, UsoDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos nuevos de las pantallas de opciones del administrador (prefijo `catalogo.opciones.` y dos errores `catalogo.error.`): la descripción de cada opción, la casilla «Aparece en la guía»
 * de cada grupo, el rótulo derivado «Lleva receta / Sin receta» y la ficha compartida («Se usa en N platos», «Activar»). Fuente: la maqueta «Opciones del administrador» (versión 3), aprobada por el
 * dueño el 02/12/2026 («Aprobado», con sus cuatro supuestos y los nueve textos nuevos), sobre DEC-CAT-021 (ficha de opción), DEC-CAT-022 («lleva receta» derivado) y DEC-CAT-023 (la guía, explícita por
 * grupo); la decisión de estas pantallas es DEC-CAT-024. Lo que la pantalla ya podía decir con un texto existente NO tiene clave nueva (una regla, un lugar): «Desactivar», «Desactivado», «Guardar»,
 * «Qué consume» y el resto de los rótulos de las opciones son los de siempre. El plural de «Se usa en N platos» lleva su propia clave porque no se componen artículos ni número en el código.
 */
const FUENTE: FuenteDeTexto = { decision: "DEC-CAT-024" };
const MODELO = "apps/web/ui/plantillas/catalogo/modelo-de-opciones.ts";
const MODELO_DE_LA_FICHA = "apps/web/ui/plantillas/catalogo/modelo-de-ficha-de-opcion.ts";
const usoDe = (nombre: string, archivo = MODELO): readonly [UsoDeTexto] => [
  { como: "FUNCION", archivo, nombre },
];

export const TEXTOS_DE_OPCIONES = {
  "catalogo.opciones.descripcion": {
    porDefecto: "Descripción",
    usos: [{ como: "DATO", dato: "descripcion-de-opcion" }],
    fuente: FUENTE,
  },
  "catalogo.opciones.aparece_en_la_guia": {
    porDefecto: "Aparece en la guía",
    usos: [{ como: "DATO", dato: "aparicion-en-la-guia-de-grupo-de-opciones" }],
    fuente: FUENTE,
  },
  "catalogo.opciones.en_la_guia": {
    porDefecto: "En la guía",
    usos: usoDe("armarLasOpciones"),
    fuente: FUENTE,
  },
  "catalogo.opciones.lleva_receta": {
    porDefecto: "Lleva receta",
    usos: usoDe("armarElRotuloDeLaReceta", MODELO_DE_LA_FICHA),
    fuente: FUENTE,
  },
  "catalogo.opciones.sin_receta": {
    porDefecto: "Sin receta",
    usos: usoDe("armarElRotuloDeLaReceta", MODELO_DE_LA_FICHA),
    fuente: FUENTE,
  },
  "catalogo.opciones.se_usa_en": {
    porDefecto: "Se usa en {cantidad} platos",
    marcadores: ["cantidad"],
    usos: usoDe("armarLaFichaDeLaFila", MODELO_DE_LA_FICHA),
    fuente: FUENTE,
  },
  "catalogo.opciones.se_usa_en_uno": {
    porDefecto: "Se usa en 1 plato",
    usos: usoDe("armarLaFichaDeLaFila", MODELO_DE_LA_FICHA),
    fuente: FUENTE,
  },
  "catalogo.opciones.activar": {
    porDefecto: "Activar",
    usos: usoDe("armarLosTextosDeLaFicha", MODELO_DE_LA_FICHA),
    fuente: FUENTE,
  },
  "catalogo.error.descripcion_larga": {
    porDefecto: "La descripción admite hasta 120 caracteres",
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
  "catalogo.error.otra_persona_cambio_las_opciones": {
    porDefecto: "Otra persona cambió las opciones. Volvé a abrir el grupo.",
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
} as const;
