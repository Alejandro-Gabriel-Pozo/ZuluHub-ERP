import type { FuenteDeTexto, UsoDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos nuevos de «Según lo que elija el cliente» en la ficha de la receta (prefijo `receta.ficha.`): el food cost del plato con cada opción elegible (guarniciones, salsas). Fuente: la maqueta
 * aprobada por el dueño el 16/12/2026 («aprobada la maqueta», DEC-PRO-114). Todo lo demás de esa sección reusa textos ya aprobados («Según lo que elija el cliente», «Costo», «Food cost», «Margen», «Sin costo»,
 * «Sin dato», «Obligatorio» y «Se puede elegir más de una»): una regla, un lugar.
 */
const FUENTE: FuenteDeTexto = { decision: "DEC-PRO-114" };
const USOS: readonly [UsoDeTexto] = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/recetas/modelo-de-elecciones-de-la-receta.ts",
    nombre: "armarLasElecciones",
  },
];

export const TEXTOS_DE_ELECCIONES_DE_LA_RECETA = {
  "receta.ficha.plato_con_la_opcion": {
    porDefecto: "Plato con la opción",
    usos: USOS,
    fuente: FUENTE,
  },
  "receta.ficha.se_cobra_de_mas": {
    porDefecto: "Se cobra {importe} de más",
    marcadores: ["importe"],
    usos: USOS,
    fuente: FUENTE,
  },
} as const;
